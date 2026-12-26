//! The icon beside the clock, and its menu. The app goes on there when its window is closed. The menu is a small window of
//! its own, so it looks like the rest of the app.

use std::{
  sync::{
    Mutex, MutexGuard,
    atomic::{AtomicBool, Ordering},
  },
  thread,
  time::{Duration, Instant},
};

use serde::Serialize;
use tauri::{
  AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Rect, Webview, WebviewUrl,
  WebviewWindowBuilder, WindowEvent,
  image::Image,
  tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};

use windows::Win32::UI::Input::KeyboardAndMouse::{
  GetAsyncKeyState, VIRTUAL_KEY, VK_LBUTTON, VK_RBUTTON,
};

const ICON: &str = "tray";
const MENU: &str = "tray";
/// Of the menu with the empty edge around it, where its shadow is.
const WIDTH: f64 = 364.0;
/// Between the menu and the edges of the screen. The empty edge comes on top.
const GAP: i32 = -4;
/// About half as tall as an icon in a bar that isn't Windows' own.
const AROUND: i32 = 12;
/// A click on the icon takes the focus from the open menu first. That one only closes it.
const JUST_CLOSED: Duration = Duration::from_millis(250);
const ROUND: Duration = Duration::from_millis(25);

macro_rules! looks {
  ($name:literal) => {
    [
      (16, include_bytes!(concat!("../icons/tray/", $name, "-16.png")).as_slice()),
      (20, include_bytes!(concat!("../icons/tray/", $name, "-20.png")).as_slice()),
      (24, include_bytes!(concat!("../icons/tray/", $name, "-24.png")).as_slice()),
      (32, include_bytes!(concat!("../icons/tray/", $name, "-32.png")).as_slice()),
    ]
  };
}
const IDLE: [(u32, &[u8]); 4] = looks!("idle");
const WORKING: [(u32, &[u8]); 4] = looks!("working");
const NEEDS_YOU: [(u32, &[u8]); 4] = looks!("needs-you");

#[derive(Default)]
pub struct Tray {
  inner: Mutex<Inner>,
  /// The app's own window listens, so it can say goodbye itself.
  is_ready: AtomicBool,
}

#[derive(Default)]
struct Inner {
  /// Of the menu, as tall as what's in it.
  height: f64,
  icon: Option<Spot>,
  closed_at: Option<Instant>,
}

/// Where the icon is on the screen.
#[derive(Clone, Copy)]
struct Spot {
  middle: i32,
  top: i32,
  bottom: i32,
}

impl Spot {
  /// Windows only knows where the icon is in its own taskbar. In a bar of another program the icon is under the pointer,
  /// while Windows still names the place where it would be. So the pointer counts, unless both are the same.
  fn of(pointer: PhysicalPosition<f64>, rect: Rect) -> Self {
    let at: PhysicalPosition<f64> = rect.position.to_physical(1.0);
    let size: PhysicalSize<f64> = rect.size.to_physical(1.0);
    let is_inside = (at.x..=at.x + size.width).contains(&pointer.x)
      && (at.y..=at.y + size.height).contains(&pointer.y);
    if is_inside {
      Self {
        middle: (at.x + size.width / 2.0) as i32,
        top: at.y as i32,
        bottom: (at.y + size.height) as i32,
      }
    } else {
      let y = pointer.y as i32;
      Self { middle: pointer.x as i32, top: y - AROUND, bottom: y + AROUND }
    }
  }
}

impl Tray {
  fn lock(&self) -> MutexGuard<'_, Inner> {
    self.inner.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
  }
}

#[derive(Clone, Serialize)]
struct Act {
  name: String,
  thread: Option<String>,
}

fn only_from(caller: &Webview, label: &str) -> Result<(), String> {
  if caller.label() == label { Ok(()) } else { Err("Only Kubyx Studio can do this.".into()) }
}

/// The picture that fits the taskbar without being scaled.
fn picture(app: &AppHandle, looks: &[(u32, &'static [u8]); 4]) -> tauri::Result<Image<'static>> {
  let scale = app.primary_monitor()?.map_or(1.0, |monitor| monitor.scale_factor());
  let wanted = (16.0 * scale).round() as u32;
  let (_, bytes) = looks.iter().find(|(size, _)| *size >= wanted).unwrap_or(&looks[3]);
  Image::from_bytes(bytes)
}

/// Brings the app's window to the front, wherever it was.
pub fn show_app(app: &AppHandle) {
  if let Some(window) = app.get_window("main") {
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
    let _ = app.emit_to("main", "app-shown", true);
  }
}

pub fn begin(app: &AppHandle) -> tauri::Result<()> {
  TrayIconBuilder::with_id(ICON)
    .icon(picture(app, &IDLE)?)
    .tooltip("Kubyx Studio")
    .on_tray_icon_event(|tray, event| {
      let TrayIconEvent::Click { button, button_state: MouseButtonState::Up, rect, position, .. } =
        event
      else {
        return;
      };
      let app = tray.app_handle();
      match button {
        MouseButton::Left => {
          close(app);
          show_app(app);
        }
        MouseButton::Right => toggle(app, Spot::of(position, rect)),
        MouseButton::Middle => {}
      }
    })
    .build(app)?;
  build(app)
}

/// Made right away and kept hidden, so it opens without waiting.
fn build(app: &AppHandle) -> tauri::Result<()> {
  let mut builder = WebviewWindowBuilder::new(app, MENU, WebviewUrl::App("index.html?overlay=tray".into()))
    .title("Kubyx Studio menu")
    .inner_size(WIDTH, 400.0)
    .transparent(true)
    .decorations(false)
    .shadow(false)
    .resizable(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .focused(false)
    .visible(false);
  // All of the app's web views share one browser, which only starts with one set of arguments.
  let main = app.config().app.windows.first();
  if let Some(arguments) = main.and_then(|window| window.additional_browser_args.as_ref()) {
    builder = builder.additional_browser_args(arguments);
  }
  let window = builder.build()?;
  let app = app.clone();
  window.on_window_event(move |event| match event {
    WindowEvent::Focused(false) => close(&app),
    // Alt F4 would end it, and then there'd be no menu anymore.
    WindowEvent::CloseRequested { api, .. } => {
      api.prevent_close();
      close(&app);
    }
    _ => {}
  });
  Ok(())
}

fn toggle(app: &AppHandle, icon: Spot) {
  let state = app.state::<Tray>();
  {
    let mut inner = state.lock();
    if inner.closed_at.is_some_and(|at| at.elapsed() < JUST_CLOSED) {
      inner.closed_at = None;
      return;
    }
    inner.icon = Some(icon);
  }
  let Some(window) = app.get_webview_window(MENU) else { return };
  let is_below = place(app);
  let _ = app.emit_to(MENU, "tray-open", is_below);
  let _ = window.show();
  let _ = window.set_focus();
  watch(app.clone());
}

/// Closes the menu when the user clicks anywhere else. Usually it loses the focus then, but after a click in a bar of
/// another program, Windows may never have given it any.
fn watch(app: AppHandle) {
  thread::spawn(move || {
    let is_down = |key: VIRTUAL_KEY| unsafe { GetAsyncKeyState(key.0 as i32) as u16 & 0x8000 != 0 };
    let is_pressed = || is_down(VK_LBUTTON) || is_down(VK_RBUTTON);
    // Not the click that opened it.
    while is_pressed() {
      thread::sleep(ROUND);
    }
    while let Some(window) = app.get_webview_window(MENU) {
      if !window.is_visible().unwrap_or(false) {
        return;
      }
      if is_pressed() {
        let (Ok(at), Ok(size), Ok(pointer)) =
          (window.outer_position(), window.outer_size(), app.cursor_position())
        else {
          return;
        };
        let (x, y) = (pointer.x as i32 - at.x, pointer.y as i32 - at.y);
        if x < 0 || y < 0 || x > size.width as i32 || y > size.height as i32 {
          return close(&app);
        }
      }
      thread::sleep(ROUND);
    }
  });
}

/// Puts the menu beside its icon, on the side with more room, and says whether that's below it.
fn place(app: &AppHandle) -> bool {
  let state = app.state::<Tray>();
  let (height, icon) = {
    let inner = state.lock();
    (inner.height, inner.icon)
  };
  let (Some(window), Some(Spot { middle, top, bottom })) = (app.get_webview_window(MENU), icon)
  else {
    return false;
  };
  let center = (top + bottom) / 2;
  let Ok(Some(monitor)) = app.monitor_from_point(f64::from(middle), f64::from(center)) else {
    return false;
  };
  let scale = monitor.scale_factor();
  let area = monitor.work_area();
  let (left, up) = (area.position.x, area.position.y);
  let (right, down) = (left + area.size.width as i32, up + area.size.height as i32);
  let wide = (WIDTH * scale).round() as i32;
  let tall = ((height * scale).round() as i32).clamp(1, down - up);
  let screen = monitor.position().y + monitor.size().height as i32 / 2;
  let is_below = center < screen;
  // Right at the edge of the bar, when that has a place of its own on the screen. Icons that Windows hides are in a small
  // window instead, and then the menu goes beside the icon.
  let y = if is_below {
    if top < up { up + GAP } else { bottom + GAP }
  } else if bottom > down {
    down - tall - GAP
  } else {
    top - tall - GAP
  };
  let _ = window.set_size(PhysicalSize::new(wide, tall));
  let _ = window.set_position(PhysicalPosition::new(
    (middle - wide / 2).clamp(left + GAP, (right - wide - GAP).max(left + GAP)),
    y.clamp(up + GAP, (down - tall - GAP).max(up + GAP)),
  ));
  is_below
}

fn close(app: &AppHandle) {
  let Some(window) = app.get_webview_window(MENU) else { return };
  if !window.is_visible().unwrap_or(false) {
    return;
  }
  app.state::<Tray>().lock().closed_at = Some(Instant::now());
  let _ = window.hide();
  let _ = app.emit_to(MENU, "tray-closed", ());
}

/// What's in the menu got taller or shorter.
#[tauri::command]
pub async fn tray_resize(app: AppHandle, caller: Webview, height: f64) -> Result<(), String> {
  only_from(&caller, MENU)?;
  app.state::<Tray>().lock().height = height;
  place(&app);
  Ok(())
}

#[tauri::command]
pub async fn tray_close(app: AppHandle, caller: Webview) -> Result<(), String> {
  only_from(&caller, MENU)?;
  close(&app);
  Ok(())
}

/// The user chose something in the menu. The app's own window does it.
#[tauri::command]
pub async fn tray_act(
  app: AppHandle,
  caller: Webview,
  name: String,
  thread: Option<String>,
) -> Result<(), String> {
  only_from(&caller, MENU)?;
  close(&app);
  if name != "quit" {
    show_app(&app);
  } else if !app.state::<Tray>().is_ready.load(Ordering::Relaxed) {
    app.exit(0);
    return Ok(());
  }
  act(&app, &name, thread);
  Ok(())
}

/// Tells the app's own window what the user wants.
pub fn act(app: &AppHandle, name: &str, thread: Option<String>) {
  let _ = app.emit_to("main", "tray-act", Act { name: name.into(), thread });
}

/// What the icon says, also while the window is closed.
#[tauri::command]
pub async fn tray_look(
  app: AppHandle,
  caller: Webview,
  look: String,
  text: String,
) -> Result<(), String> {
  only_from(&caller, "main")?;
  app.state::<Tray>().is_ready.store(true, Ordering::Relaxed);
  let Some(tray) = app.tray_by_id(ICON) else { return Ok(()) };
  let looks = match look.as_str() {
    "working" => &WORKING,
    "needs-you" => &NEEDS_YOU,
    _ => &IDLE,
  };
  let set = || -> tauri::Result<()> {
    tray.set_icon(Some(picture(&app, looks)?))?;
    tray.set_tooltip(Some(text))
  };
  set().map_err(|error| error.to_string())
}

/// Closes the window, and nothing else.
#[tauri::command]
pub async fn app_hide(app: AppHandle, caller: Webview) -> Result<(), String> {
  only_from(&caller, "main")?;
  app.get_window("main").map_or(Ok(()), |window| window.hide()).map_err(|error| error.to_string())?;
  app.emit_to("main", "app-shown", false).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn app_show(app: AppHandle, caller: Webview) -> Result<(), String> {
  only_from(&caller, "main")?;
  show_app(&app);
  Ok(())
}

#[tauri::command]
pub async fn app_quit(app: AppHandle, caller: Webview) -> Result<(), String> {
  only_from(&caller, "main")?;
  app.exit(0);
  Ok(())
}
