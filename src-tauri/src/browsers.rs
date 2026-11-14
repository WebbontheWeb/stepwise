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

/// A browser Stepwise can connect to, and where it looks for apps it may talk to (relative to
/// ~/Library/Application Support on macOS and ~/.config on Linux). Each system reads only its own.
#[allow(dead_code)]
struct Host {
    id: &'static str,
    mac: &'static str,
    linux: &'static str,
}
const HOSTS: &[Host] = &[
    Host { id: "chrome", mac: "Google/Chrome", linux: "google-chrome" },
    Host { id: "edge", mac: "Microsoft Edge", linux: "microsoft-edge" },
];

fn hosts_dir(h: &Host) -> Option<PathBuf> {
    let home = PathBuf::from(std::env::var_os("HOME")?);
    #[cfg(target_os = "macos")]
    return Some(home.join("Library/Application Support").join(h.mac).join("NativeMessagingHosts"));
    #[cfg(all(unix, not(target_os = "macos")))]
    return Some(std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).unwrap_or_else(|| home.join(".config")).join(h.linux).join("NativeMessagingHosts"));
    #[allow(unreachable_code)]
    {
        let _ = (home, h);
        None
    }
}
fn manifest_file(h: &Host) -> Option<PathBuf> {
    Some(hosts_dir(h)?.join(format!("{}.json", crate::bridge::HOST_NAME)))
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
    let text = std::fs::read_to_string(manifest_file(h)?).ok()?;
    let v: serde_json::Value = serde_json::from_str(&text).ok()?;
    v.get("path")?.as_str().map(PathBuf::from)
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
    /// The direct connection works on this system (not yet on Windows).
    pub available: bool,
}

#[tauri::command]
pub fn connection_status() -> Vec<Connection> {
    let exe = std::env::current_exe().ok();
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
                available: cfg!(unix),
            }
        })
        .collect()
}

/// Registers Stepwise with each installed Chrome / Edge. No admin rights: it's a file in the
/// browser's own folder for this user.
#[tauri::command]
pub fn connect_browsers() -> Result<Vec<Connection>, String> {
    if !cfg!(unix) {
        return Err("The direct connection isn't available on Windows yet".into());
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    for h in HOSTS {
        let known = KNOWN.iter().find(|k| k.id == h.id).unwrap();
        if locate(known).is_none() {
            continue;
        }
        let file = manifest_file(h).ok_or("no home folder")?;
        std::fs::create_dir_all(file.parent().unwrap()).map_err(|e| e.to_string())?;
        let text = serde_json::to_string_pretty(&manifest(&exe)).map_err(|e| e.to_string())?;
        std::fs::write(&file, text).map_err(|e| e.to_string())?;
    }
    Ok(connection_status())
}

/// Removes what Connect added.
#[tauri::command]
pub fn disconnect_browsers() -> Vec<Connection> {
    for h in HOSTS {
        if let Some(f) = manifest_file(h) {
            if std::fs::read_to_string(&f).is_ok_and(|t| t.contains(crate::bridge::HOST_NAME)) {
                let _ = std::fs::remove_file(f);
            }
        }
    }
    connection_status()
}

/// At start: a registration that points at a Stepwise that no longer exists (the app was moved
/// or replaced) is pointed at this one. One that points at another copy that still exists (say,
/// a development build beside the installed app) is left alone.
pub fn repair_connections() {
    let Ok(exe) = std::env::current_exe() else { return };
    for h in HOSTS {
        if let (Some(file), Some(path)) = (manifest_file(h), registered(h)) {
            if path != exe && !path.exists() {
                if let Ok(text) = serde_json::to_string_pretty(&manifest(&exe)) {
                    let _ = std::fs::write(file, text);
                }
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
    fn hosts_are_known_browsers() {
        for h in HOSTS {
            assert!(KNOWN.iter().any(|k| k.id == h.id && k.extension));
        }
    }
}
