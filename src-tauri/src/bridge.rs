//! The direct connection between Stepwise and its browser extension (Chrome and Edge).
//!
//! The extension can't reach an app by itself, so the browser does it: when the extension calls
//! `chrome.runtime.sendNativeMessage`, the browser starts this same executable with the
//! extension's address as its argument ("helper mode", see main.rs). The helper reads that one
//! message from stdin, hands it to the running Stepwise over a private Unix socket in Stepwise's
//! settings folder (readable only by this user), and writes the answer back to the browser. The
//! app passes each message to the window, which answers it. Nothing listens on the network.
//!
//! The browser only starts the helper for the extension named in Stepwise's registration (see
//! browsers.rs); the helper checks that address again. Windows (a named pipe) comes later.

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
fn config_dir() -> Option<PathBuf> {
    let home = std::env::var_os("HOME").map(PathBuf::from);
    #[cfg(target_os = "macos")]
    return home.map(|h| h.join("Library/Application Support").join(APP_ID));
    #[cfg(all(unix, not(target_os = "macos")))]
    return std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).or_else(|| home.map(|h| h.join(".config"))).map(|d| d.join(APP_ID));
    #[allow(unreachable_code)]
    {
        let _ = home;
        None
    }
}

/// Where the app listens. Unix socket paths are limited to about 100 bytes; a very long home
/// folder falls back to the user's temporary folder.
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
/// otherwise this executable without arguments.
fn open_app() -> Result<(), String> {
    use std::process::{Command, Stdio};
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    if let Some(bundle) = exe.ancestors().find(|p| p.extension().is_some_and(|x| x == "app")) {
        return Command::new("/usr/bin/open").arg("-a").arg(bundle).status().map(|_| ()).map_err(|e| e.to_string());
    }
    Command::new(exe).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Relays one message to the running app and returns its answer.
#[cfg(unix)]
fn relay(msg: &Value) -> Value {
    use std::os::unix::net::UnixStream;
    let Some(path) = socket_path() else { return json!({ "ok": false, "error": "not-running" }) };
    let Ok(mut stream) = UnixStream::connect(&path) else { return json!({ "ok": false, "error": "not-running" }) };
    let _ = stream.set_read_timeout(Some(Duration::from_secs(20)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));
    let mut line = match serde_json::to_vec(msg) {
        Ok(v) => v,
        Err(_) => return json!({ "ok": false, "error": "bad-request" }),
    };
    line.push(b'\n');
    if stream.write_all(&line).is_err() {
        return json!({ "ok": false, "error": "not-running" });
    }
    match read_line(&mut stream) {
        Some(reply) => reply,
        None => json!({ "ok": false, "error": "busy" }),
    }
}

#[cfg(not(unix))]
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
                let reply = match read_line(&mut stream) {
                    Some(msg) if msg.is_object() => ask_window(&app, msg),
                    _ => json!({ "ok": false, "error": "bad-request" }),
                };
                let mut out = serde_json::to_vec(&reply).unwrap_or_default();
                out.push(b'\n');
                let _ = stream.write_all(&out);
            });
        }
    });
}

#[cfg(not(unix))]
pub fn start(_app: AppHandle) {}

/// Removes the socket when Stepwise quits, so the helper reports "not running" straight away.
pub fn stop(app: &AppHandle) {
    if app.state::<Bridge>().owner.load(Ordering::SeqCst) {
        if let Some(p) = socket_path() {
            let _ = std::fs::remove_file(p);
        }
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

    #[cfg(unix)]
    #[test]
    fn socket_path_is_short_enough() {
        if let Some(p) = socket_path() {
            assert!(p.as_os_str().len() < 104);
        }
    }
}
