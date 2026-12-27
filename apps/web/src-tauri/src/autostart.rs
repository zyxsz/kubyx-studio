//! Opens the app when the user signs in to Windows, without its window. Windows keeps the list, and shows it in the Task Manager.

use tauri::Webview;
use windows::{
  Win32::{
    Foundation::ERROR_SUCCESS,
    System::Registry::{
      HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_BINARY, RRF_RT_REG_SZ, RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW,
    },
  },
  core::{HSTRING, PCWSTR, w},
};

/// The uninstaller takes the entry away by the name of the app.
const NAME: PCWSTR = w!("Kubyx Studio");
const LIST: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
/// What the user switched off in the Task Manager.
const SWITCHES: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run");
/// The app was opened by Windows, and not by the user.
pub const HIDDEN: &str = "--hidden";

fn only_from_app(caller: &Webview) -> Result<(), String> {
  if caller.label() == "main" { Ok(()) } else { Err("Only Kubyx Studio can do this.".into()) }
}

fn is_listed() -> bool {
  unsafe { RegGetValueW(HKEY_CURRENT_USER, LIST, NAME, RRF_RT_REG_SZ, None, None, None) == ERROR_SUCCESS }
}

/// Its first byte is odd when the entry is switched off.
fn is_switched_off() -> bool {
  let mut value = [0u8; 12];
  let mut size = value.len() as u32;
  let found = unsafe {
    RegGetValueW(
      HKEY_CURRENT_USER,
      SWITCHES,
      NAME,
      RRF_RT_REG_BINARY,
      None,
      Some(value.as_mut_ptr().cast()),
      Some(&mut size),
    )
  };
  found == ERROR_SUCCESS && value[0] % 2 == 1
}

/// `None` where it can't be used, such as in the app from source.
#[tauri::command]
pub async fn autostart_get(caller: Webview) -> Result<Option<bool>, String> {
  only_from_app(&caller)?;
  Ok((!cfg!(debug_assertions)).then(|| is_listed() && !is_switched_off()))
}

#[tauri::command]
pub async fn autostart_set(caller: Webview, on: bool) -> Result<(), String> {
  only_from_app(&caller)?;
  if cfg!(debug_assertions) {
    return Err("Only the installed app can open with Windows.".into());
  }
  // Also takes back what was switched off in the Task Manager.
  unsafe {
    let _ = RegDeleteKeyValueW(HKEY_CURRENT_USER, SWITCHES, NAME);
  }
  if !on {
    unsafe {
      let _ = RegDeleteKeyValueW(HKEY_CURRENT_USER, LIST, NAME);
    }
    return if is_listed() { Err("Windows didn’t change it.".into()) } else { Ok(()) };
  }
  let program = std::env::current_exe().map_err(|error| error.to_string())?;
  let command = HSTRING::from(format!("\"{}\" {HIDDEN}", program.display()));
  let text: Vec<u16> = command.iter().copied().chain([0]).collect();
  let result = unsafe {
    RegSetKeyValueW(
      HKEY_CURRENT_USER,
      LIST,
      NAME,
      REG_SZ.0,
      Some(text.as_ptr().cast()),
      (text.len() * 2) as u32,
    )
  };
  if result == ERROR_SUCCESS { Ok(()) } else { Err("Windows didn’t change it.".into()) }
}

pub fn is_hidden_start() -> bool {
  std::env::args().any(|one| one == HIDDEN)
}
