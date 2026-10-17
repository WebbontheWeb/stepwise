//! Copy mode, for filling in an ADO test case with Stepwise side by side: keeping the window above
//! ADO, and an opt-in global shortcut that copies the next cell while you stay in ADO.
//!
//! The global shortcut plugin is only loaded once you turn the shortcut on, and the window can only
//! choose one of the shortcuts listed here, so it can never listen for other keys typed in other
//! apps. Nothing in the window's capabilities lets it call the plugin itself.

use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

/// The shortcuts you can pick from. None of them is used by macOS, Windows, the common Linux
/// desktops, browsers or Azure DevOps, and none types a character.
#[cfg(target_os = "macos")]
pub const SHORTCUTS: &[&str] = &["Control+Alt+Super+KeyC", "Control+Alt+Super+KeyN", "Control+Alt+Super+KeyJ"];
#[cfg(not(target_os = "macos"))]
pub const SHORTCUTS: &[&str] = &["Control+Alt+Shift+KeyC", "Control+Alt+Shift+KeyN", "Control+Shift+F9"];

/// The shortcut that's registered now, if any.
#[derive(Default)]
pub struct CopyShortcut(Mutex<Option<String>>);

#[derive(Serialize)]
pub struct Support {
    supported: bool,
    /// Why global shortcuts can't work here, to show in the window.
    reason: Option<&'static str>,
    shortcuts: &'static [&'static str],
}

/// Global shortcuts need X11 on Linux. Under Wayland they would seem to register but never fire
/// while another app (ADO in a browser) has the focus.
pub fn wayland(session_type: Option<&str>, wayland_display: Option<&str>) -> bool {
    match session_type.filter(|t| !t.is_empty()) {
        Some(t) => t.eq_ignore_ascii_case("wayland"),
        None => wayland_display.is_some_and(|d| !d.is_empty()),
    }
}

fn unsupported() -> Option<&'static str> {
    if cfg!(target_os = "linux") {
        let session = std::env::var("XDG_SESSION_TYPE").ok();
        let display = std::env::var("WAYLAND_DISPLAY").ok();
        if wayland(session.as_deref(), display.as_deref()) {
            return Some("Global shortcuts don't work on Linux desktops that use Wayland, so this one would never fire while ADO has the focus.");
        }
    }
    None
}

pub fn allowed(shortcut: &str) -> bool {
    SHORTCUTS.contains(&shortcut)
}

#[tauri::command]
pub fn copy_shortcut_support() -> Support {
    let reason = unsupported();
    Support { supported: reason.is_none(), reason, shortcuts: SHORTCUTS }
}

/// Registers one of SHORTCUTS (replacing the one before), or with None unregisters it. Pressing it
/// sends "copy-next" to the window. Not async, so it runs on the main thread, where Windows and
/// macOS need hot keys to be registered.
#[tauri::command]
pub fn set_copy_shortcut(app: AppHandle, shortcut: Option<String>) -> Result<(), String> {
    let state = app.state::<CopyShortcut>();
    let mut current = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(s) = &shortcut {
        if let Some(reason) = unsupported() {
            return Err(reason.into());
        }
        if !allowed(s) {
            return Err("That isn't one of the shortcuts Stepwise offers.".into());
        }
    }
    if current.as_deref() == shortcut.as_deref() {
        return Ok(());
    }
    if app.try_state::<tauri_plugin_global_shortcut::GlobalShortcut<tauri::Wry>>().is_none() {
        if shortcut.is_none() {
            return Ok(());
        }
        app.plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        let _ = app.emit("copy-next", ());
                    }
                })
                .build(),
        )
        .map_err(|e| format!("Global shortcuts aren't available here ({e})."))?;
    }
    let shortcuts = app.global_shortcut();
    if let Some(old) = current.take() {
        let _ = shortcuts.unregister(old.as_str());
    }
    if let Some(s) = shortcut {
        shortcuts
            .register(s.as_str())
            .map_err(|e| format!("Couldn't use that shortcut. Another app may already be using it ({e})."))?;
        *current = Some(s);
    }
    Ok(())
}

/// Keeps the window above other apps' windows (ADO in a browser), or stops doing so.
#[tauri::command]
pub fn set_on_top(window: WebviewWindow, on: bool) -> Result<(), String> {
    window.set_always_on_top(on).map_err(|e| e.to_string())
}

/// Brings the window to the front: the global shortcut found a cell you should look at first.
#[tauri::command]
pub fn bring_to_front(window: WebviewWindow) -> Result<(), String> {
    let _ = window.unminimize();
    window.show().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spots_wayland_sessions() {
        assert!(wayland(Some("wayland"), None));
        assert!(wayland(Some("Wayland"), Some("")));
        assert!(wayland(None, Some("wayland-0")));
        assert!(wayland(Some(""), Some("wayland-0")));
        assert!(!wayland(Some("x11"), Some("wayland-0")));
        assert!(!wayland(Some("x11"), None));
        assert!(!wayland(Some("x11"), Some("")));
        assert!(!wayland(None, None));
    }

    #[test]
    fn only_listed_shortcuts_are_allowed() {
        for s in SHORTCUTS {
            assert!(allowed(s));
            // Every one parses, and needs at least two modifiers or a function key.
            let parsed: tauri_plugin_global_shortcut::Shortcut = s.parse().expect(s);
            assert!(parsed.mods.bits().count_ones() >= 2 || s.contains("+F"), "{s}");
        }
        for s in ["KeyA", "Shift+KeyA", "Control+KeyV", "Super+KeyC", "", "Control+Alt+Super+KeyC "] {
            assert!(!allowed(s), "{s:?}");
        }
    }
}
