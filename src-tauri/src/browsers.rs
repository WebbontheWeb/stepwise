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
