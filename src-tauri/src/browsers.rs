//! Opening ADO in the browser you choose, since people often have several and only some of them
//! can run the Stepwise extension. The window names a browser by id from the fixed list below and
//! never passes a program of its own, so it can't start anything else.

use std::path::PathBuf;

use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

/// A browser Stepwise knows how to find. `extension` says whether it can run the Stepwise
/// extension (Chromium-based browsers can; Safari and Firefox can't). Each system reads only its
/// own field (mac, win or linux), so the others look unused.
#[allow(dead_code)]
struct Known {
    id: &'static str,
    name: &'static str,
    extension: bool,
    /// macOS: the app's name in /Applications.
    mac: &'static str,
    /// Windows: the executable, under Program Files, Program Files (x86) or the user's
    /// LocalAppData.
    win: &'static [&'static str],
    /// Linux: commands to look for on the PATH.
    linux: &'static [&'static str],
}

const KNOWN: &[Known] = &[
    Known { id: "edge", name: "Microsoft Edge", extension: true, mac: "Microsoft Edge",
        win: &[r"Microsoft\Edge\Application\msedge.exe"], linux: &["microsoft-edge", "microsoft-edge-stable"] },
    Known { id: "chrome", name: "Google Chrome", extension: true, mac: "Google Chrome",
        win: &[r"Google\Chrome\Application\chrome.exe"], linux: &["google-chrome", "google-chrome-stable"] },
    Known { id: "arc", name: "Arc", extension: true, mac: "Arc", win: &[], linux: &[] },
    Known { id: "brave", name: "Brave", extension: true, mac: "Brave Browser",
        win: &[r"BraveSoftware\Brave-Browser\Application\brave.exe"], linux: &["brave-browser", "brave"] },
    Known { id: "vivaldi", name: "Vivaldi", extension: true, mac: "Vivaldi",
        win: &[r"Vivaldi\Application\vivaldi.exe"], linux: &["vivaldi", "vivaldi-stable"] },
    Known { id: "opera", name: "Opera", extension: true, mac: "Opera", win: &[], linux: &["opera"] },
    Known { id: "chromium", name: "Chromium", extension: true, mac: "Chromium",
        win: &[r"Chromium\Application\chrome.exe"], linux: &["chromium", "chromium-browser"] },
    Known { id: "safari", name: "Safari", extension: false, mac: "Safari", win: &[], linux: &[] },
    Known { id: "firefox", name: "Firefox", extension: false, mac: "Firefox",
        win: &[r"Mozilla Firefox\firefox.exe"], linux: &["firefox"] },
];

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Browser {
    pub id: String,
    pub name: String,
    pub extension: bool,
}

/// What to hand the opener for this browser on this system, if it's installed.
fn locate(k: &Known) -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        let home = std::env::var_os("HOME").map(PathBuf::from);
        let dirs = [Some(PathBuf::from("/Applications")), home.map(|h| h.join("Applications"))];
        return dirs.into_iter().flatten().any(|d| d.join(format!("{}.app", k.mac)).is_dir()).then(|| k.mac.to_string());
    }
    #[cfg(windows)]
    {
        let roots = ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"].iter().filter_map(|v| std::env::var_os(v)).map(PathBuf::from);
        let roots: Vec<PathBuf> = roots.collect();
        for rel in k.win {
            for root in &roots {
                let p = root.join(rel);
                if p.is_file() {
                    return Some(p.to_string_lossy().into_owned());
                }
            }
        }
        return None;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let path = std::env::var_os("PATH")?;
        for cmd in k.linux {
            if std::env::split_paths(&path).any(|d| d.join(cmd).is_file()) {
                return Some(cmd.to_string());
            }
        }
        return None;
    }
    #[allow(unreachable_code)]
    None
}

fn installed() -> Vec<(Browser, String)> {
    KNOWN
        .iter()
        .filter_map(|k| locate(k).map(|with| (Browser { id: k.id.into(), name: k.name.into(), extension: k.extension }, with)))
        .collect()
}

/// The browsers installed here that Stepwise can open ADO in.
#[tauri::command]
pub fn list_browsers() -> Vec<Browser> {
    installed().into_iter().map(|(b, _)| b).collect()
}

/// Opens a web link in the chosen browser (by id), or the default browser when none is chosen.
/// Returns false when the chosen browser couldn't be found and the default was used instead.
#[tauri::command]
pub fn open_url(app: AppHandle, url: String, browser: Option<String>) -> Result<bool, String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Only web links can be opened".into());
    }
    let with = browser.as_deref().filter(|id| !id.is_empty()).map(|id| {
        installed().into_iter().find(|(b, _)| b.id == id).map(|(_, with)| with)
    });
    match with {
        Some(Some(program)) => app.opener().open_url(url, Some(program)).map(|_| true),
        Some(None) => app.opener().open_url(url, None::<&str>).map(|_| false),
        None => app.opener().open_url(url, None::<&str>).map(|_| true),
    }
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_are_unique_and_safari_firefox_cant_run_the_extension() {
        let mut ids: Vec<_> = KNOWN.iter().map(|k| k.id).collect();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), KNOWN.len());
        for k in KNOWN {
            assert_eq!(k.extension, !matches!(k.id, "safari" | "firefox"), "{}", k.id);
        }
    }

    #[test]
    fn listing_never_panics() {
        let _ = list_browsers();
    }
}

/// The browser extension's folder, when Stepwise runs from its source (the folder sits next to
/// src-tauri). Packaged builds don't include it yet, so set-up only offers it when it's there.
fn extension_dir() -> Option<PathBuf> {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).parent()?.join("extension");
    dir.join("manifest.json").is_file().then_some(dir)
}

#[tauri::command]
pub fn extension_folder() -> Option<String> {
    extension_dir().map(|d| d.to_string_lossy().into_owned())
}

/// Shows the extension's folder in Finder / Explorer, for "Load unpacked".
#[tauri::command]
pub fn reveal_extension_folder(app: AppHandle) -> Result<(), String> {
    let dir = extension_dir().ok_or("The extension folder isn't included in this copy of Stepwise")?;
    app.opener().reveal_item_in_dir(dir.join("manifest.json")).map_err(|e| e.to_string())
}

// ---------- the direct connection: registering with Chrome and Edge ----------
//
// A registration is a small JSON file naming the Stepwise executable and the one extension that
// may start it. On macOS and Linux the browser finds it in its own NativeMessagingHosts folder.
// On Windows the browser looks in the registry instead (HKEY_CURRENT_USER, so no admin rights),
// whose entry points at the file, kept in Stepwise's settings folder.

/// A browser Stepwise can connect to: where it looks for apps it may talk to, relative to
/// ~/Library/Application Support on macOS, ~/.config on Linux, and HKEY_CURRENT_USER on Windows.
/// Each system reads only its own.
#[allow(dead_code)]
struct Host {
    id: &'static str,
    mac: &'static str,
    linux: &'static str,
    win: &'static str,
}
const HOSTS: &[Host] = &[
    Host { id: "chrome", mac: "Google/Chrome", linux: "google-chrome", win: r"Software\Google\Chrome\NativeMessagingHosts" },
    Host { id: "edge", mac: "Microsoft Edge", linux: "microsoft-edge", win: r"Software\Microsoft\Edge\NativeMessagingHosts" },
];

/// Where Stepwise writes the registration file for this browser.
fn manifest_file(h: &Host) -> Option<PathBuf> {
    #[cfg(windows)]
    return Some(crate::bridge::config_dir()?.join("browsers").join(format!("{}.json", h.id)));
    #[cfg(not(windows))]
    {
        let home = PathBuf::from(std::env::var_os("HOME")?);
        #[cfg(target_os = "macos")]
        let dir = home.join("Library/Application Support").join(h.mac);
        #[cfg(not(target_os = "macos"))]
        let dir = std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).unwrap_or_else(|| home.join(".config")).join(h.linux);
        Some(dir.join("NativeMessagingHosts").join(format!("{}.json", crate::bridge::HOST_NAME)))
    }
}

/// The registration file the browser itself will read, if there is one: on Windows, wherever
/// the registry entry points.
fn registration_file(h: &Host) -> Option<PathBuf> {
    #[cfg(windows)]
    return registry::get(h);
    #[cfg(not(windows))]
    manifest_file(h).filter(|f| f.is_file())
}

/// The path to start this copy of Stepwise with later on, after it has closed. An AppImage runs
/// from a temporary folder that goes away with it, and that another account could then recreate,
/// so there it's the AppImage file itself.
pub fn lasting_exe() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let var = |name| if cfg!(target_os = "linux") { std::env::var_os(name).map(PathBuf::from) } else { None };
    lasting_path(exe, var("APPIMAGE").filter(|f| f.is_file()), var("APPDIR"))
}

/// `APPIMAGE` and `APPDIR` are inherited, so they only count when `exe` is inside `APPDIR`:
/// otherwise they belong to another AppImage that started Stepwise, such as a terminal.
fn lasting_path(exe: PathBuf, appimage: Option<PathBuf>, appdir: Option<PathBuf>) -> Result<PathBuf, String> {
    let ours = appdir.is_some_and(|d| d.is_absolute() && exe.starts_with(d));
    match appimage {
        Some(file) if ours && file.is_absolute() && !in_appimage_folder(&file) => Ok(file),
        _ if in_appimage_folder(&exe) => Err("Stepwise is running from a temporary folder, and couldn't find its AppImage file".into()),
        _ => Ok(exe),
    }
}

/// Inside a temporary folder that an AppImage is mounted or unpacked in while it runs.
fn in_appimage_folder(path: &std::path::Path) -> bool {
    path.components().any(|c| {
        let name = c.as_os_str().to_string_lossy();
        name.starts_with(".mount_") || name.starts_with("appimage_extracted_")
    })
}

fn manifest(exe: &std::path::Path) -> serde_json::Value {
    serde_json::json!({
        "name": crate::bridge::HOST_NAME,
        "description": "Stepwise: lets the Stepwise extension send test cases to and from the Stepwise app",
        "path": exe.to_string_lossy(),
        "type": "stdio",
        "allowed_origins": [crate::bridge::EXTENSION_ORIGIN],
    })
}
/// The executable a registration points at, if there is one.
fn registered(h: &Host) -> Option<PathBuf> {
    let text = std::fs::read_to_string(registration_file(h)?).ok()?;
    let v: serde_json::Value = serde_json::from_str(&text).ok()?;
    if v.get("name")?.as_str()? != crate::bridge::HOST_NAME {
        return None;
    }
    v.get("path")?.as_str().map(PathBuf::from)
}

/// Writes the registration for this browser, pointing at `exe`.
fn register(h: &Host, exe: &std::path::Path) -> Result<(), String> {
    let file = manifest_file(h).ok_or("Stepwise couldn't find your settings folder")?;
    std::fs::create_dir_all(file.parent().unwrap()).map_err(|e| e.to_string())?;
    let text = serde_json::to_string_pretty(&manifest(exe)).map_err(|e| e.to_string())?;
    std::fs::write(&file, text).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    registry::set(h, &file)?;
    Ok(())
}

/// Removes this browser's registration, if it's Stepwise's.
fn unregister(h: &Host) {
    #[cfg(windows)]
    if registered(h).is_some() {
        registry::delete(h);
    }
    if let Some(f) = manifest_file(h) {
        if std::fs::read_to_string(&f).is_ok_and(|t| t.contains(crate::bridge::HOST_NAME)) {
            let _ = std::fs::remove_file(f);
        }
    }
}

/// The registry entry each browser reads: `<host.win>\io.github.webbontheweb.stepwise`, whose
/// default value is the registration file's path.
#[cfg(windows)]
mod registry {
    use super::Host;
    use std::{os::windows::ffi::OsStrExt, path::{Path, PathBuf}};
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegDeleteKeyW, RegGetValueW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_SET_VALUE,
        REG_OPTION_NON_VOLATILE, REG_SZ, RRF_RT_REG_SZ,
    };

    fn key(h: &Host) -> Vec<u16> {
        format!(r"{}\{}", h.win, crate::bridge::HOST_NAME).encode_utf16().chain(Some(0)).collect()
    }

    pub fn set(h: &Host, file: &Path) -> Result<(), String> {
        let data: Vec<u16> = file.as_os_str().encode_wide().chain(Some(0)).collect();
        unsafe {
            let mut hk: HKEY = std::ptr::null_mut();
            let st = RegCreateKeyExW(HKEY_CURRENT_USER, key(h).as_ptr(), 0, std::ptr::null(), REG_OPTION_NON_VOLATILE, KEY_SET_VALUE,
                std::ptr::null(), &mut hk, std::ptr::null_mut());
            if st != 0 {
                return Err(std::io::Error::from_raw_os_error(st as i32).to_string());
            }
            let st = RegSetValueExW(hk, std::ptr::null(), 0, REG_SZ, data.as_ptr().cast(), (data.len() * 2) as u32);
            RegCloseKey(hk);
            if st != 0 {
                return Err(std::io::Error::from_raw_os_error(st as i32).to_string());
            }
        }
        Ok(())
    }

    pub fn get(h: &Host) -> Option<PathBuf> {
        let key = key(h);
        let mut len = 0u32;
        unsafe {
            if RegGetValueW(HKEY_CURRENT_USER, key.as_ptr(), std::ptr::null(), RRF_RT_REG_SZ, std::ptr::null_mut(), std::ptr::null_mut(), &mut len) != 0 {
                return None;
            }
            let mut buf = vec![0u16; (len as usize).div_ceil(2)];
            if RegGetValueW(HKEY_CURRENT_USER, key.as_ptr(), std::ptr::null(), RRF_RT_REG_SZ, std::ptr::null_mut(), buf.as_mut_ptr().cast(), &mut len) != 0 {
                return None;
            }
            let n = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
            Some(PathBuf::from(String::from_utf16(&buf[..n]).ok()?))
        }
    }

    pub fn delete(h: &Host) {
        unsafe {
            RegDeleteKeyW(HKEY_CURRENT_USER, key(h).as_ptr());
        }
    }
}

#[derive(Serialize, Clone, Debug)]
pub struct Connection {
    pub id: String,
    pub name: String,
    /// The browser is installed here.
    pub installed: bool,
    /// Stepwise is registered with it (pointing at this copy of Stepwise).
    pub connected: bool,
    /// Registered, but pointing at another copy of Stepwise.
    pub stale: bool,
    /// The direct connection works on this system.
    pub available: bool,
}

#[tauri::command]
pub fn connection_status() -> Vec<Connection> {
    let exe = lasting_exe().ok();
    HOSTS
        .iter()
        .map(|h| {
            let known = KNOWN.iter().find(|k| k.id == h.id).unwrap();
            let reg = registered(h);
            Connection {
                id: h.id.into(),
                name: known.name.into(),
                installed: locate(known).is_some(),
                connected: reg.is_some() && reg == exe,
                stale: reg.is_some() && reg != exe,
                available: cfg!(any(unix, windows)),
            }
        })
        .collect()
}

/// Registers Stepwise with each installed Chrome / Edge. No admin rights: a file in the browser's
/// own folder for this user, or on Windows a file in Stepwise's settings folder and an entry in
/// this user's part of the registry.
#[tauri::command]
pub fn connect_browsers() -> Result<Vec<Connection>, String> {
    let exe = lasting_exe()?;
    for h in HOSTS {
        let known = KNOWN.iter().find(|k| k.id == h.id).unwrap();
        if locate(known).is_some() {
            register(h, &exe)?;
        }
    }
    Ok(connection_status())
}

/// Removes what Connect added.
#[tauri::command]
pub fn disconnect_browsers() -> Vec<Connection> {
    for h in HOSTS {
        unregister(h);
    }
    connection_status()
}

/// At start: a registration that points at a Stepwise that no longer exists (the app was moved
/// or replaced) is pointed at this one. One that points at another copy that still exists (say,
/// a development build beside the installed app) is left alone, unless it's in an AppImage's
/// temporary folder, where whatever is there now may not be Stepwise.
pub fn repair_connections() {
    let Ok(exe) = lasting_exe() else { return };
    for h in HOSTS {
        if let Some(path) = registered(h) {
            if path != exe && (!path.exists() || in_appimage_folder(&path)) {
                let _ = register(h, &exe);
            }
        }
    }
}

#[cfg(test)]
mod connection_tests {
    use super::*;

    #[test]
    fn manifest_names_only_the_extension() {
        let m = manifest(std::path::Path::new("/Applications/Stepwise.app/Contents/MacOS/stepwise"));
        assert_eq!(m["name"], crate::bridge::HOST_NAME);
        assert_eq!(m["type"], "stdio");
        assert_eq!(m["allowed_origins"], serde_json::json!([crate::bridge::EXTENSION_ORIGIN]));
    }

    #[test]
    fn appimages_are_registered_by_their_own_file() {
        let p = |s: &str| PathBuf::from(s);
        // Rooted for the system the test runs on, since Windows paths need a drive to be absolute.
        let root = if cfg!(windows) { "C:" } else { "" };
        let mounted = p(&format!("{root}/tmp/.mount_StepwiAbc123/usr/bin/stepwise"));
        let dir = p(&format!("{root}/tmp/.mount_StepwiAbc123"));
        let file = p(&format!("{root}/home/me/Stepwise.AppImage"));
        let installed = p(&format!("{root}/usr/bin/stepwise"));
        assert_eq!(lasting_path(mounted.clone(), Some(file.clone()), Some(dir.clone())), Ok(file.clone()));
        // Without its file, or with another AppImage's settings, a temporary path is refused.
        assert!(lasting_path(mounted.clone(), None, Some(dir.clone())).is_err());
        assert!(lasting_path(mounted, Some(file.clone()), Some(p(&format!("{root}/tmp/.mount_Other")))).is_err());
        // An installed Stepwise started from another AppImage keeps its own path.
        assert_eq!(lasting_path(installed.clone(), Some(file), Some(dir)), Ok(installed.clone()));
        assert_eq!(lasting_path(installed.clone(), None, None), Ok(installed));
        assert!(in_appimage_folder(&p("/tmp/appimage_extracted_0123/usr/bin/stepwise")));
    }

    #[test]
    fn hosts_are_known_browsers() {
        for h in HOSTS {
            assert!(KNOWN.iter().any(|k| k.id == h.id && k.extension));
        }
    }
}
