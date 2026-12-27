mod autostart;
mod browser;
mod notice;
mod playtest;
mod server;
mod tray;
mod update;

use tauri::Manager;
use tauri_plugin_window_state::StateFlags;

/// The window opens where the user left it, as large as it was.
const KEPT_STATE: StateFlags = StateFlags::SIZE
  .union(StateFlags::POSITION)
  .union(StateFlags::MAXIMIZED);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let mut builder = tauri::Builder::default();
  // The one in development may be open beside it.
  if !cfg!(debug_assertions) {
    builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
      tray::show_app(app);
    }));
  }
  let server = if cfg!(debug_assertions) || another_runs() {
    None
  } else {
    match server::start() {
      Ok(server) => Some(server),
      Err(error) => {
        tell(&format!("Kubyx Studio couldn’t start.\n\n{error}"));
        return;
      }
    }
  };
  if let Some(server) = &server {
    builder = builder.plugin(
      tauri::plugin::Builder::<tauri::Wry>::new("server")
        .js_init_script(server.script())
        .build(),
    );
  }
  if let Some(server) = server {
    builder = builder.manage(server);
  }
  builder
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_updater::Builder::new().build())
    // The windows over Roblox find their own place.
    .plugin(
      tauri_plugin_window_state::Builder::default()
        .with_state_flags(KEPT_STATE)
        .with_filter(|label| label == "main")
        .build(),
    )
    .manage(playtest::Playtest::default())
    .manage(tray::Tray::default())
    .manage(update::Updates::default())
    // The app is over when its own window is gone, and not only closed. The other windows would keep it running.
    .on_window_event(|window, event| {
      if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
        playtest::end(window.app_handle());
        window.app_handle().exit(0);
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
      playtest::playtest_done,
      tray::tray_resize,
      tray::tray_close,
      tray::tray_act,
      tray::tray_look,
      tray::app_hide,
      tray::app_show,
      tray::app_quit,
      notice::app_notify,
      autostart::autostart_get,
      autostart::autostart_set,
      update::update_check,
      update::update_load,
      update::update_install
    ])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      // It starts hidden, so nobody sees it jump to its place. Opened by Windows, it stays beside the clock.
      if let Some(window) = app.get_window("main").filter(|_| !autostart::is_hidden_start()) {
        window.show()?;
        window.set_focus()?;
      }
      notice::begin(app.handle());
      tray::begin(app.handle())?;
      Ok(())
    })
    .build(tauri::generate_context!())
    .expect("error while building tauri application")
    .run(|app, event| {
      if !matches!(event, tauri::RunEvent::Exit) {
        return;
      }
      if let Some(server) = app.try_state::<server::Server>() {
        server.stop();
      }
    });
}

/// Whether this app is open already. The plugin only notices once the window is being made, and that would be too late.
fn another_runs() -> bool {
  use windows::{
    core::w,
    Win32::{
      Foundation::{GetLastError, ERROR_ALREADY_EXISTS},
      System::Threading::CreateMutexW,
    },
  };
  // Held until the app ends.
  unsafe { CreateMutexW(None, false, w!("studio.kubyx.app.server")).is_ok() && GetLastError() == ERROR_ALREADY_EXISTS }
}

/// There's no window yet that could show it.
fn tell(text: &str) {
  use windows::{
    core::{w, HSTRING},
    Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR},
  };
  unsafe { MessageBoxW(None, &HSTRING::from(text), w!("Kubyx Studio"), MB_ICONERROR) };
}
