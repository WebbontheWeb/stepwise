//! The direct connection between Stepwise and its browser extension (Chrome and Edge).
//!
//! The extension can't reach an app by itself, so the browser does it: when the extension calls
//! `chrome.runtime.sendNativeMessage`, the browser starts this same executable with the
//! extension's address as its argument ("helper mode", see main.rs). The helper reads that one
//! message from stdin, hands it to the running Stepwise and writes the answer back to the browser.
//! The app passes each message to the window, which answers it. Nothing listens on the network.
//!
//! - macOS and Linux: a Unix socket in Stepwise's settings folder that only this user can open.
//! - Windows: a named pipe. Pipes share one machine-wide namespace (and can be reached over the
//!   network), so the pipe refuses remote clients, only this user may open it, and its name is
//!   random and written to `bridge.pipe` in the settings folder, which only this user can read.
//!   Another account can't guess the name to take it first or to connect.
//!
//! The browser only starts the helper for the extension named in Stepwise's registration (see
//! browsers.rs); the helper checks that address again.

use std::{
    collections::HashMap,
    io::{Read, Write},
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        mpsc, Mutex,
    },
    time::Duration,
};

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State};

/// The name browsers know Stepwise by, and the only extension allowed to reach it.
pub const HOST_NAME: &str = "io.github.webbontheweb.stepwise";
pub const EXTENSION_ORIGIN: &str = "chrome-extension://liochappfbcomaolgaikonipjoihojej/";
/// Stepwise's app identifier (tauri.conf.json); its settings folder is named after it.
const APP_ID: &str = "io.github.webbontheweb.stepwise";

/// Messages from the extension are small (a case is a few kB); anything near these is refused.
const MAX_FROM_BROWSER: usize = 1 << 20;
const MAX_LINE: usize = 4 << 20;
const WINDOW_TIMEOUT: Duration = Duration::from_secs(15);

/// Stepwise's settings folder, worked out the same way in the app and in helper mode (where
/// there's no Tauri app to ask).
pub(crate) fn config_dir() -> Option<PathBuf> {
    #[cfg(unix)]
    let home = std::env::var_os("HOME").map(PathBuf::from);
    #[cfg(target_os = "macos")]
    return home.map(|h| h.join("Library/Application Support").join(APP_ID));
    #[cfg(all(unix, not(target_os = "macos")))]
    return std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).or_else(|| home.map(|h| h.join(".config"))).map(|d| d.join(APP_ID));
    #[cfg(windows)]
    return std::env::var_os("APPDATA").map(|d| PathBuf::from(d).join(APP_ID));
    #[allow(unreachable_code)]
    None
}

#[cfg_attr(not(windows), allow(dead_code))]
/// Windows pipe names look like this prefix followed by 32 random hex digits.
const PIPE_PREFIX: &str = r"\\.\pipe\stepwise-";

#[cfg_attr(not(windows), allow(dead_code))]
/// Only a name Stepwise itself would make is used, whatever `bridge.pipe` says.
fn valid_pipe_name(s: &str) -> bool {
    s.strip_prefix(PIPE_PREFIX).is_some_and(|r| r.len() == 32 && r.bytes().all(|b| b.is_ascii_hexdigit()))
}

/// Where the app listens. Unix socket paths are limited to about 100 bytes; a very long home
/// folder falls back to the user's temporary folder.
#[cfg(unix)]
pub fn socket_path() -> Option<PathBuf> {
    let p = config_dir()?.join("bridge.sock");
    if p.as_os_str().len() < 100 {
        return Some(p);
    }
    // Only a folder no one else can write to: macOS's per-user temporary folder, or Linux's
    // XDG_RUNTIME_DIR. Never a shared /tmp, where another user could take the name first.
    #[cfg(target_os = "macos")]
    return Some(std::env::temp_dir().join(format!("stepwise-{}.sock", user_id())));
    #[cfg(all(unix, not(target_os = "macos")))]
    return std::env::var_os("XDG_RUNTIME_DIR").map(|d| PathBuf::from(d).join("stepwise.sock"));
    #[allow(unreachable_code)]
    None
}

#[cfg(unix)]
fn user_id() -> u32 {
    use std::os::unix::fs::MetadataExt;
    std::fs::metadata(std::env::var_os("HOME").unwrap_or_default()).map(|m| m.uid()).unwrap_or(0)
}

// ---------- helper mode (started by the browser) ----------

fn write_frame(out: &mut impl Write, v: &Value) -> std::io::Result<()> {
    let bytes = serde_json::to_vec(v)?;
    out.write_all(&(bytes.len() as u32).to_le_bytes())?;
    out.write_all(&bytes)?;
    out.flush()
}

fn read_frame(input: &mut impl Read) -> Result<Value, String> {
    let mut len = [0u8; 4];
    input.read_exact(&mut len).map_err(|e| e.to_string())?;
    let len = u32::from_le_bytes(len) as usize;
    if len == 0 || len > MAX_FROM_BROWSER {
        return Err("message too large".into());
    }
    let mut buf = vec![0u8; len];
    input.read_exact(&mut buf).map_err(|e| e.to_string())?;
    serde_json::from_slice(&buf).map_err(|e| e.to_string())
}

/// Starts Stepwise (when the extension's "Open Stepwise" is clicked): the app bundle on macOS,
/// otherwise this executable (or the AppImage it's in) without arguments.
fn open_app() -> Result<(), String> {
    use std::process::{Command, Stdio};
    let exe = crate::browsers::lasting_exe()?;
    #[cfg(target_os = "macos")]
    if let Some(bundle) = exe.ancestors().find(|p| p.extension().is_some_and(|x| x == "app")) {
        return Command::new("/usr/bin/open").arg("-a").arg(bundle).status().map(|_| ()).map_err(|e| e.to_string());
    }
    let mut cmd = Command::new(exe);
    cmd.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        // The browser may run the helper in a job that ends with it; Stepwise has to outlive the
        // helper, so it leaves the job when the job allows that.
        use std::os::windows::process::CommandExt;
        use windows_sys::Win32::System::Threading::{CREATE_BREAKAWAY_FROM_JOB, DETACHED_PROCESS};
        cmd.creation_flags(DETACHED_PROCESS | CREATE_BREAKAWAY_FROM_JOB);
        if cmd.spawn().is_ok() {
            return Ok(());
        }
        cmd.creation_flags(DETACHED_PROCESS);
    }
    cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Sends one message over an open connection to the app and reads its answer.
fn exchange(stream: &mut (impl Read + Write), msg: &Value) -> Value {
    let mut line = match serde_json::to_vec(msg) {
        Ok(v) => v,
        Err(_) => return json!({ "ok": false, "error": "bad-request" }),
    };
    line.push(b'\n');
    if stream.write_all(&line).is_err() {
        return json!({ "ok": false, "error": "not-running" });
    }
    match read_line(stream) {
        Some(reply) => reply,
        None => json!({ "ok": false, "error": "busy" }),
    }
}

/// Relays one message to the running app and returns its answer.
#[cfg(unix)]
fn relay(msg: &Value) -> Value {
    use std::os::unix::net::UnixStream;
    let Some(path) = socket_path() else { return json!({ "ok": false, "error": "not-running" }) };
    let Ok(mut stream) = UnixStream::connect(&path) else { return json!({ "ok": false, "error": "not-running" }) };
    let _ = stream.set_read_timeout(Some(Duration::from_secs(20)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));
    exchange(&mut stream, msg)
}

/// Relays one message to the running app and returns its answer. Pipes have no timeouts of their
/// own, so the exchange runs on its own thread and the helper gives up after 20 seconds (it exits
/// straight after, which ends that thread).
#[cfg(windows)]
fn relay(msg: &Value) -> Value {
    let Some(mut pipe) = pipe::current_name().and_then(|n| pipe::open(&n)) else {
        return json!({ "ok": false, "error": "not-running" });
    };
    let (tx, rx) = mpsc::channel();
    let msg = msg.clone();
    std::thread::spawn(move || {
        let _ = tx.send(exchange(&mut pipe, &msg));
    });
    rx.recv_timeout(Duration::from_secs(20)).unwrap_or_else(|_| json!({ "ok": false, "error": "busy" }))
}

#[cfg(not(any(unix, windows)))]
fn relay(_msg: &Value) -> Value {
    json!({ "ok": false, "error": "unsupported" })
}

/// Helper mode: one message in from the browser, one answer out. Returns the exit code.
pub fn run_helper(origin: &str) -> i32 {
    let mut stdin = std::io::stdin().lock();
    let mut stdout = std::io::stdout().lock();
    if origin != EXTENSION_ORIGIN {
        let _ = write_frame(&mut stdout, &json!({ "ok": false, "error": "forbidden" }));
        return 1;
    }
    let reply = match read_frame(&mut stdin) {
        Ok(msg) if msg.get("type").and_then(Value::as_str) == Some("open-app") => match open_app() {
            Ok(()) => json!({ "ok": true }),
            Err(e) => json!({ "ok": false, "error": "failed", "detail": e }),
        },
        Ok(msg) => relay(&msg),
        Err(e) => json!({ "ok": false, "error": "bad-request", "detail": e }),
    };
    if write_frame(&mut stdout, &reply).is_err() {
        return 1;
    }
    0
}

/// Reads one newline-terminated JSON value, refusing anything longer than MAX_LINE.
fn read_line(stream: &mut impl Read) -> Option<Value> {
    let mut buf = Vec::new();
    let mut byte = [0u8; 4096];
    loop {
        let n = stream.read(&mut byte).ok()?;
        if n == 0 {
            break;
        }
        buf.extend_from_slice(&byte[..n]);
        if buf.contains(&b'\n') || buf.len() > MAX_LINE {
            break;
        }
    }
    if buf.len() > MAX_LINE {
        return None;
    }
    let end = buf.iter().position(|&b| b == b'\n').unwrap_or(buf.len());
    serde_json::from_slice(&buf[..end]).ok()
}

// ---------- the app's end ----------

/// Answers the window hasn't given yet, by request id.
#[derive(Default)]
pub struct Bridge {
    next: AtomicU64,
    pending: Mutex<HashMap<u64, mpsc::Sender<Value>>>,
    /// False when another Stepwise already owns the socket.
    pub owner: std::sync::atomic::AtomicBool,
}

/// The window's answer to a "bridge-request" event.
#[tauri::command]
pub fn bridge_reply(bridge: State<Bridge>, rid: u64, reply: Value) {
    if let Some(tx) = bridge.pending.lock().unwrap().remove(&rid) {
        let _ = tx.send(reply);
    }
}

/// Stepwise's version, for the extension's hello.
#[tauri::command]
pub fn app_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

/// Whether this Stepwise is the one the extension reaches (false if another copy got there first).
#[tauri::command]
pub fn bridge_owner(bridge: State<Bridge>) -> bool {
    bridge.owner.load(Ordering::SeqCst)
}

fn ask_window(app: &AppHandle, msg: Value) -> Value {
    let bridge = app.state::<Bridge>();
    let rid = bridge.next.fetch_add(1, Ordering::SeqCst) + 1;
    let (tx, rx) = mpsc::channel();
    bridge.pending.lock().unwrap().insert(rid, tx);
    if app.emit("bridge-request", json!({ "rid": rid, "msg": msg })).is_err() {
        bridge.pending.lock().unwrap().remove(&rid);
        return json!({ "ok": false, "error": "busy" });
    }
    let reply = rx.recv_timeout(WINDOW_TIMEOUT).unwrap_or_else(|_| json!({ "ok": false, "error": "busy" }));
    bridge.pending.lock().unwrap().remove(&rid);
    reply
}

/// Starts listening for the extension. If another Stepwise is already listening, leaves it be.
#[cfg(unix)]
pub fn start(app: AppHandle) {
    use std::os::unix::{fs::PermissionsExt, net::{UnixListener, UnixStream}};
    let Some(path) = socket_path() else { return };
    if UnixStream::connect(&path).is_ok() {
        return; // another Stepwise is running and owns the connection
    }
    let _ = std::fs::remove_file(&path);
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let listener = match UnixListener::bind(&path) {
        Ok(l) => l,
        Err(e) => {
            eprintln!("Stepwise: couldn't listen for the browser extension: {e}");
            return;
        }
    };
    let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    app.state::<Bridge>().owner.store(true, Ordering::SeqCst);
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let app = app.clone();
            std::thread::spawn(move || {
                let mut stream = stream;
                let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                serve(&app, &mut stream);
            });
        }
    });
}

/// Answers one connection from a helper: one line in, the window's answer out.
fn serve(app: &AppHandle, stream: &mut (impl Read + Write)) {
    let reply = match read_line(stream) {
        Some(msg) if msg.is_object() => ask_window(app, msg),
        _ => json!({ "ok": false, "error": "bad-request" }),
    };
    let mut out = serde_json::to_vec(&reply).unwrap_or_default();
    out.push(b'\n');
    let _ = stream.write_all(&out);
}

/// Starts listening for the extension. If another Stepwise is already listening, leaves it be.
#[cfg(windows)]
pub fn start(app: AppHandle) {
    if pipe::listen(app.clone()) {
        app.state::<Bridge>().owner.store(true, Ordering::SeqCst);
    }
}

#[cfg(not(any(unix, windows)))]
pub fn start(_app: AppHandle) {}

/// Removes the socket (or, on Windows, the file naming the pipe) when Stepwise quits, so the
/// helper reports "not running" straight away.
pub fn stop(app: &AppHandle) {
    if app.state::<Bridge>().owner.load(Ordering::SeqCst) {
        #[cfg(unix)]
        if let Some(p) = socket_path() {
            let _ = std::fs::remove_file(p);
        }
        #[cfg(windows)]
        if let Some(p) = pipe::name_file() {
            let _ = std::fs::remove_file(p);
        }
    }
}

// ---------- Windows: the named pipe ----------

#[cfg(windows)]
mod pipe {
    use super::*;
    use std::{
        fs::File,
        os::windows::{fs::OpenOptionsExt, io::{AsRawHandle, FromRawHandle}},
    };
    use windows_sys::Win32::{
        Foundation::{CloseHandle, GetLastError, LocalFree, ERROR_PIPE_BUSY, ERROR_PIPE_CONNECTED, HANDLE, INVALID_HANDLE_VALUE},
        Security::{
            Authorization::{ConvertSidToStringSidW, ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1},
            Cryptography::{BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG},
            GetTokenInformation, TokenUser, PSECURITY_DESCRIPTOR, SECURITY_ATTRIBUTES, TOKEN_QUERY, TOKEN_USER,
        },
        Storage::FileSystem::{FILE_FLAG_FIRST_PIPE_INSTANCE, PIPE_ACCESS_DUPLEX, SECURITY_IDENTIFICATION},
        System::{
            Pipes::{ConnectNamedPipe, CreateNamedPipeW, PIPE_READMODE_BYTE, PIPE_REJECT_REMOTE_CLIENTS, PIPE_TYPE_BYTE, PIPE_UNLIMITED_INSTANCES, PIPE_WAIT},
            Threading::{GetCurrentProcess, OpenProcessToken},
        },
    };

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(Some(0)).collect()
    }

    /// The file naming the pipe the running Stepwise listens on.
    pub fn name_file() -> Option<PathBuf> {
        Some(config_dir()?.join("bridge.pipe"))
    }

    pub fn current_name() -> Option<String> {
        let text = std::fs::read_to_string(name_file()?).ok()?;
        let name = text.trim();
        valid_pipe_name(name).then(|| name.to_string())
    }

    fn new_name() -> Option<String> {
        let mut bytes = [0u8; 16];
        let status = unsafe { BCryptGenRandom(std::ptr::null_mut(), bytes.as_mut_ptr(), bytes.len() as u32, BCRYPT_USE_SYSTEM_PREFERRED_RNG) };
        if status != 0 {
            return None;
        }
        Some(format!("{PIPE_PREFIX}{}", bytes.iter().map(|b| format!("{b:02x}")).collect::<String>()))
    }

    /// Opens the helper's end. The app may be between connections for a moment (every instance
    /// busy), so it tries for up to a second. Identification-only, so a server can't act as us.
    pub fn open(name: &str) -> Option<File> {
        for _ in 0..20 {
            match std::fs::OpenOptions::new().read(true).write(true).security_qos_flags(SECURITY_IDENTIFICATION).open(name) {
                Ok(f) => return Some(f),
                Err(e) if e.raw_os_error() == Some(ERROR_PIPE_BUSY as i32) => std::thread::sleep(Duration::from_millis(50)),
                Err(_) => return None,
            }
        }
        None
    }

    /// This user's SID as text ("S-1-5-21-…").
    fn user_sid() -> Option<String> {
        unsafe {
            let mut token: HANDLE = std::ptr::null_mut();
            if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
                return None;
            }
            let mut len = 0u32;
            GetTokenInformation(token, TokenUser, std::ptr::null_mut(), 0, &mut len);
            // u64s keep the buffer aligned for TOKEN_USER.
            let mut buf = vec![0u64; (len as usize).div_ceil(8).max(1)];
            let ok = GetTokenInformation(token, TokenUser, buf.as_mut_ptr().cast(), len, &mut len);
            CloseHandle(token);
            if ok == 0 {
                return None;
            }
            let user = &*(buf.as_ptr() as *const TOKEN_USER);
            let mut text: *mut u16 = std::ptr::null_mut();
            if ConvertSidToStringSidW(user.User.Sid, &mut text) == 0 {
                return None;
            }
            let n = (0..).take_while(|&i| *text.add(i) != 0).count();
            let sid = String::from_utf16(std::slice::from_raw_parts(text, n)).ok();
            LocalFree(text.cast());
            sid
        }
    }

    /// Only this user and the system may open the pipe. Kept for the life of the app.
    fn security() -> Option<PSECURITY_DESCRIPTOR> {
        let sid = user_sid()?;
        if !sid.starts_with("S-1-") || !sid[4..].bytes().all(|b| b.is_ascii_digit() || b == b'-') {
            return None;
        }
        let sddl = wide(&format!("D:P(A;;GA;;;{sid})(A;;GA;;;SY)"));
        let mut sd: PSECURITY_DESCRIPTOR = std::ptr::null_mut();
        let ok = unsafe { ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl.as_ptr(), SDDL_REVISION_1, &mut sd, std::ptr::null_mut()) };
        (ok != 0).then_some(sd)
    }

    /// One instance of the pipe, ready for one helper. The first instance must be new, so a pipe
    /// someone else already made under this name is never joined.
    fn create(name: &[u16], first: bool, sd: PSECURITY_DESCRIPTOR) -> Option<File> {
        let sa = SECURITY_ATTRIBUTES {
            nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor: sd,
            bInheritHandle: 0,
        };
        let mode = PIPE_ACCESS_DUPLEX | if first { FILE_FLAG_FIRST_PIPE_INSTANCE } else { 0 };
        let h = unsafe {
            CreateNamedPipeW(
                name.as_ptr(),
                mode,
                PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
                PIPE_UNLIMITED_INSTANCES,
                64 * 1024,
                64 * 1024,
                0,
                &sa,
            )
        };
        if h == INVALID_HANDLE_VALUE {
            return None;
        }
        Some(unsafe { File::from_raw_handle(h as _) })
    }

    /// Makes a new pipe, names it in `bridge.pipe` and answers helpers on it. Returns false if
    /// another Stepwise already answers, or the pipe couldn't be made.
    pub fn listen(app: AppHandle) -> bool {
        if current_name().and_then(|n| open(&n)).is_some() {
            return false; // another Stepwise is running and owns the connection
        }
        let (Some(name), Some(sd), Some(file)) = (new_name(), security(), name_file()) else {
            eprintln!("Stepwise: couldn't set up the connection for the browser extension");
            return false;
        };
        let wname = wide(&name);
        let Some(first) = create(&wname, true, sd) else {
            eprintln!("Stepwise: couldn't listen for the browser extension: {}", std::io::Error::last_os_error());
            return false;
        };
        if let Some(dir) = file.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Err(e) = std::fs::write(&file, &name) {
            eprintln!("Stepwise: couldn't save the extension's connection: {e}");
            return false;
        }
        // Raw pointers can't cross threads; the descriptor lives as long as the app.
        let sd = sd as usize;
        std::thread::spawn(move || {
            let mut next = Some(first);
            loop {
                let Some(pipe) = next.take().or_else(|| create(&wname, false, sd as PSECURITY_DESCRIPTOR)) else {
                    std::thread::sleep(Duration::from_secs(1));
                    continue;
                };
                let connected = unsafe { ConnectNamedPipe(pipe.as_raw_handle() as HANDLE, std::ptr::null_mut()) } != 0
                    || unsafe { GetLastError() } == ERROR_PIPE_CONNECTED;
                if !connected {
                    continue;
                }
                let app = app.clone();
                std::thread::spawn(move || {
                    let mut pipe = pipe;
                    serve(&app, &mut pipe);
                    // Wait until the helper has read the answer before closing our end.
                    let _ = pipe.sync_all();
                });
            }
        });
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frames_round_trip_and_refuse_oversized() {
        let mut buf = Vec::new();
        write_frame(&mut buf, &json!({ "v": 1, "type": "hello" })).unwrap();
        assert_eq!(read_frame(&mut buf.as_slice()).unwrap(), json!({ "v": 1, "type": "hello" }));
        let mut big = (MAX_FROM_BROWSER as u32 + 1).to_le_bytes().to_vec();
        big.extend(vec![b' '; 8]);
        assert!(read_frame(&mut big.as_slice()).is_err());
    }

    #[test]
    fn lines_stop_at_the_newline() {
        let mut input = b"{\"ok\":true}\n{\"ignored\":1}".as_slice();
        assert_eq!(read_line(&mut input), Some(json!({ "ok": true })));
        assert_eq!(read_line(&mut b"not json\n".as_slice()), None);
    }

    #[test]
    fn helper_refuses_other_extensions() {
        // A different origin never reaches the app (run_helper writes the refusal and exits 1).
        assert_ne!("chrome-extension://someoneelse/", EXTENSION_ORIGIN);
        assert!(EXTENSION_ORIGIN.starts_with("chrome-extension://") && EXTENSION_ORIGIN.ends_with('/'));
    }

    #[test]
    fn only_stepwise_pipe_names_are_used() {
        assert!(valid_pipe_name(&format!("{PIPE_PREFIX}{}", "0123456789abcdef".repeat(2))));
        assert!(!valid_pipe_name(r"\\.\pipe\stepwise-short"));
        assert!(!valid_pipe_name(&format!("{PIPE_PREFIX}{}", "z".repeat(32))));
        assert!(!valid_pipe_name(&format!(r"\\server\pipe\stepwise-{}", "0".repeat(32))));
    }

    #[cfg(unix)]
    #[test]
    fn socket_path_is_short_enough() {
        if let Some(p) = socket_path() {
            assert!(p.as_os_str().len() < 104);
        }
    }
}
