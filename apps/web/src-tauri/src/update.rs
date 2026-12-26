//! Newer versions of the installed app. It asks GitHub for them, loads one when the user wants it, and lets the installer take over.
//! The plugin refuses whatever isn't signed with our key.

use std::sync::{
  atomic::{AtomicBool, Ordering},
  Arc, Mutex,
};

use serde::Serialize;
use tauri::{ipc::Channel, AppHandle, Manager, State, Webview};
use tauri_plugin_updater::{Update, UpdaterExt};
use tauri_plugin_window_state::AppHandleExt;

use crate::{playtest, server::Server};

#[derive(Default)]
pub struct Updates(Mutex<Option<Found>>);

#[derive(Clone)]
struct Found {
  update: Update,
  file: Option<Arc<Vec<u8>>>,
  /// Set once there's no way back, because the server is closed.
  is_leaving: Arc<AtomicBool>,
}

#[derive(Serialize)]
pub struct News {
  version: String,
  notes: String,
}

fn only_from_app(caller: &Webview) -> Result<(), String> {
  if caller.label() == "main" {
    Ok(())
  } else {
    Err("Only Kubyx Studio can do this.".into())
  }
}

/// The app from source is updated with git.
#[tauri::command]
pub async fn update_check(
  app: AppHandle,
  caller: Webview,
  updates: State<'_, Updates>,
) -> Result<Option<News>, String> {
  only_from_app(&caller)?;
  if cfg!(debug_assertions) {
    return Ok(None);
  }
  let is_leaving = Arc::new(AtomicBool::new(false));
  let (closing, handle) = (is_leaving.clone(), app.clone());
  let found = app
    .updater_builder()
    // The installer can't replace files that are still used.
    .on_before_exit(move || {
      closing.store(true, Ordering::SeqCst);
      let _ = handle.save_window_state(crate::KEPT_STATE);
      playtest::end(&handle);
      if let Some(server) = handle.try_state::<Server>() {
        server.stop();
      }
      handle.cleanup_before_exit();
    })
    .build()
    .map_err(|error| error.to_string())?
    .check()
    .await
    .map_err(|error| error.to_string())?;
  let Some(update) = found else {
    return Ok(None);
  };
  let news = News {
    version: update.version.clone(),
    notes: update.body.clone().unwrap_or_default(),
  };
  let mut known = updates.0.lock().map_err(|error| error.to_string())?;
  // What's loaded already stays.
  if known.as_ref().is_none_or(|one| one.update.version != update.version) {
    *known = Some(Found {
      update,
      file: None,
      is_leaving,
    });
  }
  Ok(Some(news))
}

fn found(updates: &Updates) -> Result<Found, String> {
  let known = updates.0.lock().map_err(|error| error.to_string())?;
  known.clone().ok_or("There’s no newer version.".into())
}

/// Tells how much of it is there, from 0 to 1.
#[tauri::command]
pub async fn update_load(
  caller: Webview,
  updates: State<'_, Updates>,
  progress: Channel<f64>,
) -> Result<(), String> {
  only_from_app(&caller)?;
  let Found { update, file, .. } = found(&updates)?;
  if file.is_some() {
    return Ok(());
  }
  let (mut loaded, mut told) = (0, 0);
  let bytes = update
    .download(
      |chunk, size| {
        loaded += chunk;
        let Some(size) = size.filter(|size| *size > 0) else {
          return;
        };
        let percent = loaded as u64 * 100 / size;
        if percent > told {
          told = percent;
          let _ = progress.send(percent.min(100) as f64 / 100.0);
        }
      },
      || {},
    )
    .await
    .map_err(|error| error.to_string())?;
  let mut known = updates.0.lock().map_err(|error| error.to_string())?;
  if let Some(one) = known.as_mut().filter(|one| one.update.version == update.version) {
    one.file = Some(Arc::new(bytes));
  }
  Ok(())
}

/// Ends the app. The installer opens the new version when it's done.
#[tauri::command]
pub async fn update_install(caller: Webview, updates: State<'_, Updates>) -> Result<(), String> {
  only_from_app(&caller)?;
  let Found {
    update,
    file,
    is_leaving,
  } = found(&updates)?;
  let file = file.ok_or("The new version isn’t loaded yet.")?;
  let result = tauri::async_runtime::spawn_blocking(move || update.install(file.as_slice()))
    .await
    .map_err(|error| error.to_string())?;
  let Err(error) = result else { return Ok(()) };
  if is_leaving.load(Ordering::SeqCst) {
    crate::tell(&format!(
      "The update couldn’t start, and nothing was changed. Open Kubyx Studio again.\n\n{error}"
    ));
    std::process::exit(1);
  }
  Err(error.to_string())
}
