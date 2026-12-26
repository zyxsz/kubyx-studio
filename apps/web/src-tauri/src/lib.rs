mod browser;
mod playtest;

use tauri::Manager;
use tauri_plugin_window_state::StateFlags;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_notification::init())
    .plugin(tauri_plugin_opener::init())
    // The window opens where the user left it, as large as it was. The windows over Roblox find their own place.
    .plugin(
      tauri_plugin_window_state::Builder::default()
        .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
        .with_filter(|label| label == "main")
        .build(),
    )
    .manage(playtest::Playtest::default())
    // The app is over when its own window is. The overlay would keep it running.
    .on_window_event(|window, event| {
      if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
        playtest::end(window.app_handle());
      }
    })
    .invoke_handler(tauri::generate_handler![
      browser::browser_open,
      browser::browser_place,
      browser::browser_move,
      browser::browser_close,
      browser::browser_call,
      playtest::playtest_begin,
      playtest::playtest_end,
      playtest::playtest_act,
      playtest::playtest_resize,
      playtest::playtest_picture,
      playtest::playtest_pick,
      playtest::playtest_done
    ])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      // It starts hidden, so nobody sees it jump to its place.
      if let Some(window) = app.get_window("main") {
        window.show()?;
        window.set_focus()?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
