//! Windows' own notifications, under the app's name and with its icon. A click on one opens its Thread.

use std::{fs, path::PathBuf};

use tauri::{AppHandle, Manager, Webview};
use tauri_winrt_notification::{Error, Toast};
use windows::{
  Win32::{
    Foundation::ERROR_SUCCESS,
    System::Registry::{HKEY_CURRENT_USER, REG_SZ, RegSetKeyValueW},
  },
  core::HSTRING,
};

use crate::tray;

const PICTURE: &[u8] = include_bytes!("../icons/128x128@2x.png");

/// The one in development is another app for Windows, so its notifications can be turned off on their own.
fn id(app: &AppHandle) -> String {
  let id = &app.config().identifier;
  if cfg!(debug_assertions) { format!("{id}.dev") } else { id.clone() }
}

fn write(key: &str, name: &str, value: &str) -> bool {
  let text: Vec<u16> = value.encode_utf16().chain([0]).collect();
  unsafe {
    RegSetKeyValueW(
      HKEY_CURRENT_USER,
      &HSTRING::from(key),
      &HSTRING::from(name),
      REG_SZ.0,
      Some(text.as_ptr().cast()),
      (text.len() * 2) as u32,
    ) == ERROR_SUCCESS
  }
}

/// Tells Windows what the app is called and looks like. Without that, it shows no notifications of it.
pub fn begin(app: &AppHandle) {
  let picture = || -> Option<PathBuf> {
    let folder = app.path().app_local_data_dir().ok()?;
    let path = folder.join("notification.png");
    fs::create_dir_all(folder).ok()?;
    fs::write(&path, PICTURE).ok()?;
    Some(path)
  };
  let key = format!("Software\\Classes\\AppUserModelId\\{}", id(app));
  let is_known = write(&key, "DisplayName", "Kubyx Studio")
    && picture().is_some_and(|path| write(&key, "IconUri", &path.to_string_lossy()));
  if !is_known {
    log::warn!("Windows doesn't know the app's name for notifications");
  }
}

#[tauri::command]
pub async fn app_notify(
  app: AppHandle,
  caller: Webview,
  title: String,
  line: String,
  text: Option<String>,
  thread: Option<String>,
  is_silent: Option<bool>,
) -> Result<(), String> {
  if caller.label() != "main" {
    return Err("Only Kubyx Studio can do this.".into());
  }
  let mut toast = Toast::new(&id(&app)).title(&title).text1(&line);
  if let Some(text) = text {
    toast = toast.text2(&text);
  }
  // The app plays a sound of its own then.
  if is_silent.unwrap_or(false) {
    toast = toast.sound(None);
  }
  let clicked = app.clone();
  toast
    .on_activated(move |_| {
      tray::show_app(&clicked);
      if let Some(thread) = &thread {
        tray::act(&clicked, "thread", Some(thread.clone()));
      }
      Ok(())
    })
    .show()
    .map_err(|error: Error| error.to_string())
}
