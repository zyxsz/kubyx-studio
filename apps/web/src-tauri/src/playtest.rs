//! The small overlay over Roblox, for writing things down while playing. It's a window of its own that stays above the
//! game. Nothing is put into Roblox: this only looks at where its window is, and at what's on the screen.

use std::{
  sync::{
    Arc, Mutex, MutexGuard,
    atomic::{AtomicBool, Ordering},
  },
  thread,
  time::Duration,
};

use serde::Serialize;
use tauri::{
  AppHandle, Emitter, Manager, State, Webview, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
  ipc::Response,
};
use windows::{
  Win32::{
    Foundation::{CloseHandle, HWND, POINT, RECT},
    Graphics::Gdi::{
      BI_RGB, BITMAPINFO, BITMAPINFOHEADER, BitBlt, ClientToScreen, CreateCompatibleBitmap,
      CreateCompatibleDC, DIB_RGB_COLORS, DeleteDC, DeleteObject, GetDC, GetDIBits, ReleaseDC,
      SRCCOPY, SelectObject,
    },
    System::Threading::{
      OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
    },
    UI::{
      Input::KeyboardAndMouse::{
        GetAsyncKeyState, HOT_KEY_MODIFIERS, MOD_ALT, MOD_NOREPEAT, MOD_SHIFT, RegisterHotKey,
        UnregisterHotKey, VIRTUAL_KEY, VK_F2, VK_F3, VK_LBUTTON,
      },
      WindowsAndMessaging::{
        GetClientRect, GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId, HWND_TOPMOST,
        IsIconic, IsWindow, MSG, PM_REMOVE, PeekMessageW, SW_HIDE, SWP_NOACTIVATE, SWP_NOSIZE,
        SWP_SHOWWINDOW, SetForegroundWindow, SetWindowPos, ShowWindow, WM_HOTKEY,
      },
    },
  },
  core::PWSTR,
};

const BAR: &str = "overlay";
const PICKER: &str = "capture";
const WRITE: i32 = 1;
const SNAP: i32 = 2;
/// F2 and F3: close to WASD, and games don't use them.
const KEYS: [(i32, VIRTUAL_KEY); 2] = [(WRITE, VK_F2), (SNAP, VK_F3)];
/// They also work while one of these is held, such as Alt for locking the camera, or Shift for running.
const HELD: [HOT_KEY_MODIFIERS; 3] = [HOT_KEY_MODIFIERS(0), MOD_ALT, MOD_SHIFT];
/// Between the overlay and the edge of the game, at first.
const MARGIN: i32 = 16;

#[derive(Default)]
pub struct Playtest(Mutex<Inner>);

#[derive(Default)]
struct Inner {
  running: Option<Arc<AtomicBool>>,
  /// Windows' own handles.
  game: isize,
  bar: isize,
  picker: isize,
  /// The inside of the game's window, on the screen.
  rect: RECT,
  /// From the top left of the game.
  offset: Option<(i32, i32)>,
  /// Of the overlay, in real pixels.
  size: (i32, i32),
  /// Where it was put last, to notice when the user drags it.
  placed: Option<(i32, i32)>,
  is_writing: bool,
  picture: Vec<u8>,
}

impl Playtest {
  fn lock(&self) -> MutexGuard<'_, Inner> {
    self.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
  }
}

#[derive(Clone, Serialize)]
struct Offset {
  x: i32,
  y: i32,
}

fn to_text(error: impl std::fmt::Display) -> String {
  error.to_string()
}

fn only_from_app(caller: &Webview) -> Result<(), String> {
  if matches!(caller.label(), "main" | BAR | PICKER) {
    Ok(())
  } else {
    Err("Only Kubyx Studio can do this.".into())
  }
}

fn window(raw: isize) -> HWND {
  HWND(raw as *mut _)
}

/// The program a window belongs to. Asks for no more than its name.
fn is_roblox(window: HWND) -> bool {
  let wanted = if cfg!(debug_assertions) {
    std::env::var("KUBYX_ROBLOX_EXE").ok()
  } else {
    None
  }
  .unwrap_or_else(|| "RobloxPlayerBeta.exe".into());
  unsafe {
    let mut process = 0;
    GetWindowThreadProcessId(window, Some(&mut process));
    let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process) else {
      return false;
    };
    let mut name = [0u16; 512];
    let mut length = name.len() as u32;
    let found = QueryFullProcessImageNameW(
      handle,
      PROCESS_NAME_WIN32,
      PWSTR(name.as_mut_ptr()),
      &mut length,
    );
    let _ = CloseHandle(handle);
    found.is_ok()
      && String::from_utf16_lossy(&name[..length as usize])
        .to_lowercase()
        .ends_with(&format!("\\{}", wanted.to_lowercase()))
  }
}

fn inside(window: HWND) -> Option<RECT> {
  unsafe {
    let mut rect = RECT::default();
    GetClientRect(window, &mut rect).ok()?;
    let mut corner = POINT::default();
    if !ClientToScreen(window, &mut corner).as_bool() || rect.right < 200 || rect.bottom < 150 {
      return None;
    }
    Some(RECT {
      left: corner.x,
      top: corner.y,
      right: corner.x + rect.right,
      bottom: corner.y + rect.bottom,
    })
  }
}

/// Keeps the overlay inside the game.
fn spot(rect: RECT, offset: (i32, i32), size: (i32, i32)) -> (i32, i32) {
  let right = (rect.right - size.0).max(rect.left);
  let bottom = (rect.bottom - size.1).max(rect.top);
  (
    (rect.left + offset.0).clamp(rect.left, right),
    (rect.top + offset.1).clamp(rect.top, bottom),
  )
}

/// What's on the screen where the game is, as a bitmap file.
fn grab(rect: RECT) -> Option<Vec<u8>> {
  let (width, height) = (rect.right - rect.left, rect.bottom - rect.top);
  // Each line of a bitmap ends on a multiple of four bytes.
  let line = (width as usize * 3).div_ceil(4) * 4;
  let mut pixels = vec![0u8; line * height as usize];
  let mut info = BITMAPINFO {
    bmiHeader: BITMAPINFOHEADER {
      biSize: size_of::<BITMAPINFOHEADER>() as u32,
      biWidth: width,
      biHeight: height,
      biPlanes: 1,
      biBitCount: 24,
      biCompression: BI_RGB.0,
      ..Default::default()
    },
    ..Default::default()
  };
  let lines = unsafe {
    let screen = GetDC(None);
    let copy = CreateCompatibleDC(Some(screen));
    let bitmap = CreateCompatibleBitmap(screen, width, height);
    let before = SelectObject(copy, bitmap.into());
    let copied = BitBlt(copy, 0, 0, width, height, Some(screen), rect.left, rect.top, SRCCOPY);
    SelectObject(copy, before);
    let lines = if copied.is_ok() {
      GetDIBits(
        copy,
        bitmap,
        0,
        height as u32,
        Some(pixels.as_mut_ptr().cast()),
        &mut info,
        DIB_RGB_COLORS,
      )
    } else {
      0
    };
    let _ = DeleteObject(bitmap.into());
    let _ = DeleteDC(copy);
    ReleaseDC(None, screen);
    lines
  };
  if lines == 0 {
    return None;
  }
  let mut file = Vec::with_capacity(54 + pixels.len());
  file.extend(b"BM");
  file.extend((54 + pixels.len() as u32).to_le_bytes());
  file.extend([0; 4]);
  file.extend(54u32.to_le_bytes());
  file.extend(40u32.to_le_bytes());
  file.extend(width.to_le_bytes());
  file.extend(height.to_le_bytes());
  file.extend(1u16.to_le_bytes());
  file.extend(24u16.to_le_bytes());
  file.extend([0; 24]);
  file.extend(pixels);
  Some(file)
}

/// Each key has a number of its own for every key that can be held with it.
fn set_keys(on: bool) {
  for (id, key) in KEYS {
    for (index, held) in HELD.into_iter().enumerate() {
      let id = id + index as i32 * 10;
      unsafe {
        let _ = if on {
          RegisterHotKey(None, id, held | MOD_NOREPEAT, u32::from(key.0))
        } else {
          UnregisterHotKey(None, id)
        };
      }
    }
  }
}

/// Shows or hides the overlay, moves it along with the game, and notices when the user drags it.
fn follow(app: &AppHandle, has_keys: &mut bool) {
  let state = app.state::<Playtest>();
  let front = unsafe { GetForegroundWindow() };
  let is_game = is_roblox(front);
  let mut is_gone = false;
  let (bar, game, is_shown, target) = {
    let mut inner = state.lock();
    if inner.game != 0 && !unsafe { IsWindow(Some(window(inner.game))).as_bool() } {
      inner.game = 0;
      is_gone = true;
    }
    if is_game {
      inner.game = front.0 as isize;
    }
    let is_ours = front.0 as isize == inner.bar || front.0 as isize == inner.picker;
    let game = window(inner.game);
    let is_open = unsafe { IsWindow(Some(game)).as_bool() && !IsIconic(game).as_bool() };
    let rect = if is_open { inside(game) } else { None };
    let is_shown = rect.is_some() && (is_game || is_ours);
    let mut target = None;
    if let Some(rect) = rect.filter(|_| is_shown) {
      let has_moved = rect != inner.rect;
      inner.rect = rect;
      let bar = window(inner.bar);
      let mut now = RECT::default();
      let is_held = unsafe {
        let _ = GetWindowRect(bar, &mut now);
        GetAsyncKeyState(VK_LBUTTON.0 as i32) < 0
      };
      let was_dragged = inner
        .placed
        .is_some_and(|placed| placed != (now.left, now.top));
      if was_dragged && !has_moved && !inner.is_writing {
        if !is_held {
          let offset = (now.left - rect.left, now.top - rect.top);
          inner.offset = Some(offset);
          let at = spot(rect, offset, inner.size);
          inner.placed = Some(at);
          target = Some(at);
          let _ = app.emit_to(BAR, "overlay-moved", Offset { x: offset.0, y: offset.1 });
        }
      } else {
        let at = spot(rect, inner.offset.unwrap_or((MARGIN, MARGIN * 4)), inner.size);
        inner.placed = Some(at);
        target = Some(at);
      }
    } else {
      inner.placed = None;
    }
    (inner.bar, inner.game, is_shown, target)
  };
  if is_gone {
    let _ = app.emit_to("main", "playtest-gone", ());
  }
  // Without the lock, because these wait for the thread that owns the window.
  unsafe {
    if let Some((x, y)) = target {
      let _ = SetWindowPos(
        window(bar),
        Some(HWND_TOPMOST),
        x,
        y,
        0,
        0,
        SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW,
      );
    } else if !is_shown {
      let _ = ShowWindow(window(bar), SW_HIDE);
    }
  }
  let wants_keys = is_game && game != 0;
  if wants_keys != *has_keys {
    *has_keys = wants_keys;
    set_keys(wants_keys);
  }
}

/// Gives one of the overlay's windows the keyboard. Tauri takes them for hidden, because they're shown without it.
fn focus(app: &AppHandle, label: &str, raw: isize) {
  unsafe {
    let _ = SetForegroundWindow(window(raw));
  }
  if let Some(window) = app.get_webview_window(label) {
    let _ = AsRef::<Webview>::as_ref(&window).set_focus();
  }
}

fn write(app: &AppHandle) {
  let state = app.state::<Playtest>();
  let bar = {
    let mut inner = state.lock();
    inner.is_writing = true;
    inner.bar
  };
  let _ = app.emit_to(BAR, "overlay-write", ());
  focus(app, BAR, bar);
}

fn snap(app: &AppHandle) {
  let state = app.state::<Playtest>();
  let rect = state.lock().rect;
  let Some(picture) = grab(rect) else {
    return;
  };
  state.lock().picture = picture;
  let _ = app.emit_to(PICKER, "capture-begin", ());
}

/// Runs on a thread of its own, because Windows sends the keys to the thread that asked for them.
fn watch(app: AppHandle, running: Arc<AtomicBool>) {
  let mut has_keys = false;
  let mut round = 0u32;
  while running.load(Ordering::Relaxed) {
    let mut message = MSG::default();
    while unsafe { PeekMessageW(&mut message, None, WM_HOTKEY, WM_HOTKEY, PM_REMOVE).as_bool() } {
      match message.wParam.0 as i32 % 10 {
        WRITE => write(&app),
        SNAP => snap(&app),
        _ => {}
      }
    }
    if round.is_multiple_of(5) {
      follow(&app, &mut has_keys);
    }
    round = round.wrapping_add(1);
    thread::sleep(Duration::from_millis(20));
  }
  if has_keys {
    set_keys(false);
  }
}

fn build(app: &AppHandle, label: &str, size: (f64, f64)) -> Result<WebviewWindow, String> {
  if let Some(window) = app.get_webview_window(label) {
    return Ok(window);
  }
  let address = WebviewUrl::App(format!("index.html?overlay={label}").into());
  let mut builder = WebviewWindowBuilder::new(app, label, address)
    .title("Kubyx Studio overlay")
    .inner_size(size.0, size.1)
    .transparent(true)
    .decorations(false)
    .shadow(false)
    .resizable(false)
    .always_on_top(true)
    .skip_taskbar(true)
    // It would be in every picture otherwise.
    .content_protected(true)
    .focused(false)
    .focusable(false)
    .visible(false);
  // All of the app's web views share one browser, which only starts with one set of arguments.
  let main = app.config().app.windows.first();
  if let Some(arguments) = main.and_then(|window| window.additional_browser_args.as_ref()) {
    builder = builder.additional_browser_args(arguments);
  }
  builder.build().map_err(to_text)
}

/// Shows the overlay as soon as Roblox is in front.
#[tauri::command]
pub async fn playtest_begin(
  app: AppHandle,
  caller: Webview,
  state: State<'_, Playtest>,
  offset: Option<(i32, i32)>,
) -> Result<(), String> {
  only_from_app(&caller)?;
  if state.lock().running.is_some() {
    return Ok(());
  }
  let bar = build(&app, BAR, (220.0, 36.0))?;
  let picker = build(&app, PICKER, (800.0, 600.0))?;
  let size = bar.outer_size().map_err(to_text)?;
  let running = Arc::new(AtomicBool::new(true));
  {
    let mut inner = state.lock();
    inner.bar = bar.hwnd().map_err(to_text)?.0 as isize;
    inner.picker = picker.hwnd().map_err(to_text)?.0 as isize;
    inner.size = (size.width as i32, size.height as i32);
    inner.offset = offset;
    // The window of the last playtest is gone.
    inner.game = 0;
    inner.placed = None;
    inner.is_writing = false;
    inner.running = Some(running.clone());
  }
  thread::spawn(move || watch(app, running));
  Ok(())
}

pub fn end(app: &AppHandle) {
  let state = app.state::<Playtest>();
  let running = state.lock().running.take();
  if let Some(running) = running {
    running.store(false, Ordering::Relaxed);
  }
  state.lock().picture = Vec::new();
  for label in [BAR, PICKER] {
    if let Some(window) = app.get_webview_window(label) {
      let _ = window.destroy();
    }
  }
}

#[tauri::command]
pub async fn playtest_end(app: AppHandle, caller: Webview) -> Result<(), String> {
  only_from_app(&caller)?;
  end(&app);
  Ok(())
}

/// The same as the keys, for the overlay's own buttons.
#[tauri::command]
pub async fn playtest_act(app: AppHandle, caller: Webview, snap: bool) -> Result<(), String> {
  only_from_app(&caller)?;
  if snap {
    self::snap(&app);
  } else {
    write(&app);
  }
  Ok(())
}

/// The overlay grows while something is written in it.
#[tauri::command]
pub async fn playtest_resize(
  app: AppHandle,
  caller: Webview,
  state: State<'_, Playtest>,
  width: f64,
  height: f64,
) -> Result<(), String> {
  only_from_app(&caller)?;
  let Some(bar) = app.get_webview_window(BAR) else {
    return Ok(());
  };
  let scale = bar.scale_factor().map_err(to_text)?;
  let size = ((width * scale).ceil() as i32, (height * scale).ceil() as i32);
  let (raw, at) = {
    let mut inner = state.lock();
    inner.size = size;
    let at = spot(inner.rect, inner.offset.unwrap_or((MARGIN, MARGIN * 4)), size);
    if inner.placed.is_some() {
      inner.placed = Some(at);
    }
    (inner.bar, at)
  };
  unsafe {
    SetWindowPos(window(raw), None, at.0, at.1, size.0, size.1, SWP_NOACTIVATE).map_err(to_text)
  }
}

/// The game as it was when the key was pressed.
#[tauri::command]
pub async fn playtest_picture(
  caller: Webview,
  state: State<'_, Playtest>,
) -> Result<Response, String> {
  only_from_app(&caller)?;
  Ok(Response::new(std::mem::take(&mut state.lock().picture)))
}

/// Covers the game with its picture, so a part of it can be selected.
#[tauri::command]
pub async fn playtest_pick(
  app: AppHandle,
  caller: Webview,
  state: State<'_, Playtest>,
) -> Result<(), String> {
  only_from_app(&caller)?;
  let (raw, rect) = {
    let mut inner = state.lock();
    inner.is_writing = true;
    (inner.picker, inner.rect)
  };
  unsafe {
    SetWindowPos(
      window(raw),
      Some(HWND_TOPMOST),
      rect.left,
      rect.top,
      rect.right - rect.left,
      rect.bottom - rect.top,
      SWP_SHOWWINDOW,
    )
    .map_err(to_text)?;
  }
  focus(&app, PICKER, raw);
  Ok(())
}

/// Back to the game.
#[tauri::command]
pub async fn playtest_done(
  caller: Webview,
  state: State<'_, Playtest>,
) -> Result<(), String> {
  only_from_app(&caller)?;
  let (game, picker) = {
    let mut inner = state.lock();
    inner.is_writing = false;
    (inner.game, inner.picker)
  };
  unsafe {
    // While this app is still in front, it may hand that on.
    let _ = SetForegroundWindow(window(game));
    let _ = ShowWindow(window(picker), SW_HIDE);
  }
  Ok(())
}
