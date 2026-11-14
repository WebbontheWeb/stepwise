// Prevents an extra console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // The browser starts Stepwise with the extension's address to pass it one message (see
    // bridge.rs). That never opens a window.
    if let Some(origin) = std::env::args().skip(1).find(|a| a.starts_with("chrome-extension://")) {
        std::process::exit(stepwise_lib::run_bridge_helper(&origin));
    }
    stepwise_lib::run();
}
