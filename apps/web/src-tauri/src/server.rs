//! The installed app brings its own server along, with a Bun that runs it. In development, `bun run app` starts it instead.

use std::{
  fs::{create_dir_all, File},
  net::TcpListener,
  os::windows::{io::AsRawHandle, process::CommandExt},
  process::{Child, Command, Stdio},
  sync::Mutex,
  time::{Duration, Instant},
};

use windows::Win32::{
  Foundation::HANDLE,
  System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
    SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK,
  },
};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
/// How long it may take to save and to close what it started.
const PATIENCE: Duration = Duration::from_secs(8);

pub struct Server {
  pub port: u16,
  child: Mutex<Option<Child>>,
}

/// Starts the server on a port nobody uses. It says why when it can't.
pub fn start() -> Result<Server, String> {
  let folder = std::env::current_exe()
    .ok()
    .and_then(|exe| Some(exe.parent()?.join("server")))
    .ok_or("The app doesn’t know where it is.")?;
  let port = TcpListener::bind(("127.0.0.1", 0))
    .and_then(|listener| listener.local_addr())
    .map_err(|error| error.to_string())?
    .port();
  let home = std::env::var("USERPROFILE").map_err(|error| error.to_string())?;
  let data = std::path::Path::new(&home).join(".kubyx-studios");
  create_dir_all(&data).map_err(|error| error.to_string())?;
  let log = File::create(data.join("server.log")).map_err(|error| error.to_string())?;
  let errors = log.try_clone().map_err(|error| error.to_string())?;
  let child = Command::new(folder.join("bun.exe"))
    .args(["run", "--no-install", "--no-env-file", "src/main.ts"])
    .current_dir(folder.join("apps").join("server"))
    .env("KUBYX_INSTALLED", "1")
    .env("KUBYX_PORT", port.to_string())
    // Not even a leftover of development may lead it to other data.
    .env_remove("KUBYX_DATA_FOLDER")
    .env_remove("DATABASE_URL")
    // It closes by itself when nobody holds this end anymore.
    .stdin(Stdio::piped())
    .stdout(log)
    .stderr(errors)
    .creation_flags(CREATE_NO_WINDOW)
    .spawn()
    .map_err(|error| format!("{error} ({})", folder.join("bun.exe").display()))?;
  end_with_the_app(&child);
  Ok(Server {
    port,
    child: Mutex::new(Some(child)),
  })
}

/// Windows ends the server when the app is gone, also after a crash. What the server started is left alone, because a Studio
/// may have unsaved work.
fn end_with_the_app(child: &Child) {
  unsafe {
    let Ok(job) = CreateJobObjectW(None, None) else {
      return;
    };
    let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
    limits.BasicLimitInformation.LimitFlags =
      JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK;
    let _ = SetInformationJobObject(
      job,
      JobObjectExtendedLimitInformation,
      std::ptr::from_ref(&limits).cast(),
      size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
    );
    let _ = AssignProcessToJobObject(job, HANDLE(child.as_raw_handle()));
    // The job is never closed here. Windows does that together with the app.
  }
}

impl Server {
  /// Lets it save first, and ends it when that takes too long.
  pub fn stop(&self) {
    let Some(mut child) = self.child.lock().ok().and_then(|mut one| one.take()) else {
      return;
    };
    drop(child.stdin.take());
    let from = Instant::now();
    while from.elapsed() < PATIENCE {
      if matches!(child.try_wait(), Ok(Some(_))) {
        return;
      }
      std::thread::sleep(Duration::from_millis(50));
    }
    let _ = child.kill();
  }

  /// Tells the interface where the server is. Other sites in the browser panel don't hear it.
  pub fn script(&self) -> String {
    format!(
      "if (location.hostname === 'tauri.localhost') window.KUBYX_SERVER = 'http://localhost:{}';",
      self.port
    )
  }
}
