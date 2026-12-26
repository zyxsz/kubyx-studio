//! The web browser in the side panel. Each Thread has a page of its own, in a webview on top of the window. They share their
//! cookies, but not with the app. The pages can't reach the app: only the app's own webview may call these commands.

use serde::{Deserialize, Serialize};
use tauri::{
  AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Rect, Url, Webview, WebviewBuilder,
  WebviewUrl,
  webview::{NewWindowResponse, PageLoadEvent},
};

const APP: &str = "main";

/// Where the page goes, in the app's own pixels.
#[derive(Clone, Copy, Deserialize)]
pub struct Bounds {
  x: f64,
  y: f64,
  width: f64,
  height: f64,
}

impl From<Bounds> for Rect {
  fn from(bounds: Bounds) -> Self {
    Rect {
      position: LogicalPosition::new(bounds.x, bounds.y).into(),
      size: LogicalSize::new(bounds.width.max(1.0), bounds.height.max(1.0)).into(),
    }
  }
}

/// What the app hears about the page.
#[derive(Clone, Serialize)]
struct Page {
  view: String,
  url: String,
  is_loading: bool,
}

fn is_page(url: &Url) -> bool {
  matches!(url.scheme(), "http" | "https") || url.as_str() == "about:blank"
}

fn only_from_app(caller: &Webview) -> Result<(), String> {
  if caller.label() == APP {
    Ok(())
  } else {
    Err("Only Kubyx Studio can do this.".into())
  }
}

fn to_text(error: impl std::fmt::Display) -> String {
  error.to_string()
}

/// The app gives each page a name of its own.
fn label(view: &str) -> Result<String, String> {
  let is_name = !view.is_empty()
    && view.len() <= 60
    && view.chars().all(|sign| sign.is_ascii_alphanumeric() || sign == '-');
  if is_name {
    Ok(format!("browser-{view}"))
  } else {
    Err("There’s no such browser.".into())
  }
}

fn browser(app: &AppHandle, view: &str) -> Result<Webview, String> {
  app
    .get_webview(&label(view)?)
    .ok_or_else(|| "The browser isn’t open.".into())
}

/// Opens a page, and the browser itself the first time.
#[tauri::command]
pub async fn browser_open(
  caller: Webview,
  app: AppHandle,
  view: String,
  url: String,
  bounds: Bounds,
) -> Result<(), String> {
  only_from_app(&caller)?;
  let url: Url = url.parse().map_err(to_text)?;
  if !is_page(&url) {
    return Err("Only web pages can be opened here.".into());
  }
  let label = label(&view)?;
  if let Some(open) = app.get_webview(&label) {
    open.navigate(url).map_err(to_text)?;
    return open.set_bounds(bounds.into()).map_err(to_text);
  }

  let folder = app
    .path()
    .app_local_data_dir()
    .map_err(to_text)?
    .join("browser");
  let same_place = app.clone();
  let same_view = view.clone();
  let builder = WebviewBuilder::new(label, WebviewUrl::External(url))
    .data_directory(folder)
    .on_navigation(is_page)
    // There are no tabs, so a new one opens in the same place.
    .on_new_window(move |url, _| {
      if is_page(&url)
        && let Ok(open) = browser(&same_place, &same_view)
      {
        let _ = open.navigate(url);
      }
      NewWindowResponse::Deny
    })
    .on_page_load(move |webview, load| {
      let _ = webview.emit_to(
        APP,
        "browser-page",
        Page {
          view: view.clone(),
          url: load.url().to_string(),
          is_loading: load.event() == PageLoadEvent::Started,
        },
      );
    });
  let rect: Rect = bounds.into();
  let window = app
    .get_window(APP)
    .ok_or_else(|| String::from("The window is gone."))?;
  window
    .add_child(builder, rect.position, rect.size)
    .map_err(to_text)?;
  Ok(())
}

/// Windows' own webview can be muted, but Tauri has no function for it.
fn mute(webview: &Webview, is_muted: bool) {
  use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_8;
  use windows_core::Interface;
  let _ = webview.with_webview(move |platform| {
    // SAFETY: this runs on the main thread, where the webview lives.
    let _ = unsafe {
      platform
        .controller()
        .CoreWebView2()
        .and_then(|core| core.cast::<ICoreWebView2_8>())
        .and_then(|core| core.SetIsMuted(is_muted))
    };
  });
}

/// Moves it with the panel, and hides it while something else is in front. Without its panel, it's silent too.
#[tauri::command]
pub async fn browser_place(
  caller: Webview,
  app: AppHandle,
  view: String,
  bounds: Option<Bounds>,
  is_silent: bool,
) -> Result<(), String> {
  only_from_app(&caller)?;
  let Some(open) = app.get_webview(&label(&view)?) else {
    return Ok(());
  };
  mute(&open, is_silent);
  match bounds {
    Some(bounds) => {
      open.set_bounds(bounds.into()).map_err(to_text)?;
      open.show().map_err(to_text)
    }
    None => open.hide().map_err(to_text),
  }
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Move {
  Back,
  Forward,
  Reload,
  Stop,
}

#[tauri::command]
pub async fn browser_move(
  caller: Webview,
  app: AppHandle,
  view: String,
  to: Move,
) -> Result<(), String> {
  only_from_app(&caller)?;
  let open = browser(&app, &view)?;
  match to {
    Move::Back => open.eval("history.back()"),
    Move::Forward => open.eval("history.forward()"),
    Move::Reload => open.reload(),
    Move::Stop => open.eval("window.stop()"),
  }
  .map_err(to_text)
}

#[tauri::command]
pub async fn browser_close(caller: Webview, app: AppHandle, view: String) -> Result<(), String> {
  only_from_app(&caller)?;
  match app.get_webview(&label(&view)?) {
    Some(open) => open.close().map_err(to_text),
    None => Ok(()),
  }
}

/// One command of the browser's own remote control, for the agent of the Thread. Nothing outside of the app can use it, as
/// it could with a port.
#[tauri::command]
pub async fn browser_call(
  caller: Webview,
  app: AppHandle,
  view: String,
  method: String,
  params: String,
) -> Result<String, String> {
  use webview2_com::CallDevToolsProtocolMethodCompletedHandler;
  use windows_core::HSTRING;
  only_from_app(&caller)?;
  let open = browser(&app, &view)?;
  let (answer, mut answers) = tauri::async_runtime::channel::<Result<String, String>>(1);
  open
    .with_webview(move |platform| {
      let failed = answer.clone();
      let handler =
        CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |result, json| {
          let _ = answer.try_send(match result {
            Ok(()) => Ok(json),
            Err(error) if json.is_empty() => Err(error.to_string()),
            Err(_) => Err(json),
          });
          Ok(())
        }));
      // SAFETY: this runs on the main thread, where the webview lives.
      let asked = unsafe {
        platform.controller().CoreWebView2().and_then(|core| {
          core.CallDevToolsProtocolMethod(&HSTRING::from(method), &HSTRING::from(params), &handler)
        })
      };
      if let Err(error) = asked {
        let _ = failed.try_send(Err(error.to_string()));
      }
    })
    .map_err(to_text)?;
  answers
    .recv()
    .await
    .unwrap_or_else(|| Err("The browser closed.".into()))
}
