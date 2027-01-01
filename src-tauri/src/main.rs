// The interface is the same page the browser build ships; this shell adds
// native menus and file dialogs.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{webview::PageLoadEvent, AppHandle, Manager, Runtime, State, WindowEvent};

/// Files the person picked or opened. The page names one by its place in this list,
/// so it can never write anywhere else.
#[derive(Default)]
struct Files {
    known: Mutex<Vec<PathBuf>>,
    /// Asked for by the system and not yet taken by the page.
    pending: Mutex<Vec<PathBuf>>,
}

impl Files {
    fn token(&self, path: &Path) -> usize {
        let mut known = self.known.lock().unwrap_or_else(|e| e.into_inner());
        known.iter().position(|p| p == path).unwrap_or_else(|| {
            known.push(path.to_path_buf());
            known.len() - 1
        })
    }
}

#[derive(serde::Serialize)]
struct Opened {
    name: String,
    data: Vec<u8>,
    /// Set for a project file, which Save may write back to.
    token: Option<usize>,
}

fn file_name(path: &Path) -> String {
    path.file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default()
}

fn is_project(path: &Path) -> bool {
    path.extension().is_some_and(|e| e.eq_ignore_ascii_case("perfwright") || e.eq_ignore_ascii_case("json"))
}

fn read(files: &Files, path: &Path) -> Result<Opened, String> {
    let name = file_name(path);
    // A project is a few hundred KB at most; refuse anything far larger.
    if std::fs::metadata(path).map_err(|e| format!("Could not open {name}: {e}"))?.len() > 5_000_000 {
        return Err(format!("{name} is too large to be a project."));
    }
    let data = std::fs::read(path).map_err(|e| format!("Could not open {name}: {e}"))?;
    Ok(Opened { token: is_project(path).then(|| files.token(path)), name, data })
}

#[tauri::command]
async fn open_dialog(app: AppHandle) -> Result<Vec<Opened>, String> {
    let (tx, mut rx) = tauri::async_runtime::channel(1);
    app.run_on_main_thread(move || {
        let dialog = rfd::AsyncFileDialog::new()
            .add_filter(
                "Perfwright project, KiCad, Wokwi",
                &["perfwright", "json", "net", "kicad_sch", "sch", "zip", "ino", "py"],
            )
            .pick_files();
        tauri::async_runtime::spawn(async move { tx.send(dialog.await).await });
    })
    .map_err(|e| e.to_string())?;
    let files = app.state::<Files>();
    rx.recv().await.flatten().unwrap_or_default().iter().map(|f| read(&files, f.path())).collect()
}

/// Asks where to keep the project. Nothing is written until write_project.
#[tauri::command]
async fn pick_project(app: AppHandle, name: String) -> Result<Option<(usize, String)>, String> {
    let Some(path) = ask_save(&app, name, true).await? else { return Ok(None) };
    Ok(Some((app.state::<Files>().token(&path), file_name(&path))))
}

#[tauri::command]
fn write_project(files: State<Files>, token: usize, text: String) -> Result<(), String> {
    let path = files.known.lock().unwrap_or_else(|e| e.into_inner()).get(token).cloned();
    let path = path.ok_or("That file is not open any more.")?;
    // Written beside it and renamed, so a failure never leaves half a project.
    let mut part = path.clone().into_os_string();
    part.push(".part");
    std::fs::write(&part, text)
        .and_then(|()| std::fs::rename(&part, &path))
        .map_err(|e| format!("Could not save {}: {e}", path.display()))
}

#[tauri::command]
fn take_opened(files: State<Files>) -> Vec<Opened> {
    let paths = std::mem::take(&mut *files.pending.lock().unwrap_or_else(|e| e.into_inner()));
    paths.iter().filter_map(|p| read(&files, p).ok()).collect()
}

/// The one web page the app opens. The address is fixed here, not taken from the page.
#[tauri::command]
fn open_releases() -> Result<(), String> {
    const URL: &str = "https://github.com/cvcvka5/perfwright-app/releases/latest";
    let (program, args): (&str, &[&str]) = if cfg!(target_os = "macos") {
        ("open", &[URL])
    } else if cfg!(windows) {
        ("explorer", &[URL])
    } else {
        ("xdg-open", &[URL])
    };
    std::process::Command::new(program).args(args).spawn().map(drop).map_err(|e| e.to_string())
}

async fn ask_save(app: &AppHandle, name: String, project: bool) -> Result<Option<PathBuf>, String> {
    let (tx, mut rx) = tauri::async_runtime::channel(1);
    app.run_on_main_thread(move || {
        let mut dialog = rfd::AsyncFileDialog::new().set_file_name(name);
        if project {
            dialog = dialog.add_filter("Perfwright project", &["perfwright", "json"]);
        }
        let dialog = dialog.save_file();
        tauri::async_runtime::spawn(async move { tx.send(dialog.await).await });
    })
    .map_err(|e| e.to_string())?;
    Ok(rx.recv().await.flatten().map(|f| f.path().to_path_buf()))
}

/// Asks where to save and writes there. The dialog has to be created on the main thread,
/// but waiting for it there would freeze the window (on Linux, for good).
async fn save(app: AppHandle, name: String, data: Vec<u8>) -> Result<(), String> {
    let Some(path) = ask_save(&app, name, false).await? else {
        return Ok(()); // cancelled
    };
    std::fs::write(&path, data).map_err(|e| format!("Could not save {}: {e}", path.display()))
}

#[tauri::command]
async fn save_file(app: AppHandle, name: String, text: String) -> Result<(), String> {
    save(app, name, text.into_bytes()).await
}

#[tauri::command]
async fn save_bytes(app: AppHandle, name: String, data: Vec<u8>) -> Result<(), String> {
    save(app, name, data).await
}

/// The system print dialog. On macOS the sheets go to the default browser instead:
/// window.print() does nothing in that webview, and its native print call is not dependable.
#[tauri::command]
fn print_page(window: tauri::WebviewWindow, page: String) -> Result<(), String> {
    if cfg!(target_os = "macos") {
        let file = std::env::temp_dir().join("perfwright-print.html");
        std::fs::write(&file, page).map_err(|e| e.to_string())?;
        std::process::Command::new("open")
            .arg(&file)
            .status()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
    window.print().map_err(|e| e.to_string())
}

/// The page decides whether the window may go, so that it can ask about unsaved code first.
/// Without the page there is nothing to ask about.
const CLOSE: &str = "window.perfClose ? window.perfClose() : window.__TAURI__.core.invoke('quit_app')";

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

/// Used by CI: with PERFWRIGHT_SMOKE set, the page checks itself, writes the
/// result there and the app exits.
#[tauri::command]
fn smoke_report(app: AppHandle, text: String) {
    if let Ok(path) = std::env::var("PERFWRIGHT_SMOKE") {
        let ok = text.starts_with("ok");
        let _ = std::fs::write(path, text);
        app.exit(if ok { 0 } else { 1 });
    }
}

const SMOKE: &str = r##"
setTimeout(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms)), q = s => document.querySelector(s);
  const report = text => window.__TAURI__.core.invoke('smoke_report', { text });
  try {
    if (q('#gallery').hidden) q('#demos').click();
    q('#gallery [data-demo]').click(); await sleep(500);
    q('#modes [data-mode="simulate"]').click();
    let seen = '';
    for (let i = 0; i < 60; i++) { await sleep(100); seen += q('#simlive').textContent.split('Net voltages')[0]; }
    if (q('#simerr').textContent) throw new Error(q('#simerr').textContent);
    if (!seen.includes('lit')) throw new Error('simulator ran but the LED never lit');
    await report('ok: ' + q('#foot').textContent);
  } catch (e) { await report('fail: ' + e.message); }
}, 1000);
"##;

fn run_js<R: Runtime>(app: &AppHandle<R>, js: &str) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.eval(js);
    }
}

/// Shortcuts belong to the native menu on macOS only. On Windows and Linux the page
/// receives the keys as well, so binding them here would run every command twice.
fn keys(shortcut: &str) -> Option<&str> {
    cfg!(target_os = "macos").then_some(shortcut)
}

fn menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let item = |id: &str, text: &str, keys: Option<&str>| MenuItem::with_id(app, id, text, true, keys);
    let line = || PredefinedMenuItem::separator(app);
    let export = Submenu::with_items(app, "Export", true, &[
        &item("export-json", "Project JSON…", None)?, &item("export-net", "Netlist…", None)?, &item("export-spice", "SPICE…", None)?,
        &item("export-bom", "Bill of materials…", None)?, &item("export-shopping", "Shopping list…", None)?,
        &item("export-wires", "Jumper list…", None)?,
        &item("export-cuts", "Wire cut sheet 1:1…", None)?,
        &item("export-kicadpcb", "KiCad PCB…", None)?, &item("export-gerber", "Gerber files…", None)?,
        &item("export-step", "STEP model…", None)?,
        &item("export-svg", "Board SVG…", None)?, &item("export-png", "Board PNG…", None)?,
        &item("export-sketch", "Arduino sketch…", None)?, &item("export-python", "Python program…", None)?,
        &item("export-pdf", "Datasheet (PDF)…", None)?,
        &item("export-guide", "Build guide…", None)?,
        &item("export-report", "Check report…", None)?, &item("export-schem", "Schematic SVG…", None)?,
        &item("export-print", "Print sheet 1:1…", None)?,
    ])?;
    let file = Submenu::with_items(app, "File", true, &[
        &item("clear", "New project", keys("CmdOrCtrl+N"))?, &item("projbtn", "Projects…", keys("CmdOrCtrl+O"))?,
        &item("open", "Import file…", keys("CmdOrCtrl+Shift+O"))?,
        &item("save", "Save", keys("CmdOrCtrl+S"))?, &item("save-as", "Save as…", keys("CmdOrCtrl+Shift+S"))?,
        &item("export-backup", "Back up everything…", None)?, &export,
    ])?;
    let edit = Submenu::with_items(app, "Edit", true, &[
        &item("undo", "Undo", keys("CmdOrCtrl+Z"))?, &item("redo", "Redo", keys("CmdOrCtrl+Shift+Z"))?,
    ])?;
    let view = Submenu::with_items(app, "Mode", true, &[
        &item("vtop", "Top view", None)?, &item("vbot", "Solder side", None)?, &item("vsch", "Schematic", None)?, &line()?,
        &item("tab-checks", "Design", keys("CmdOrCtrl+1"))?, &item("tab-guide", "Build", keys("CmdOrCtrl+2"))?,
        &item("tab-sim", "Simulate", keys("CmdOrCtrl+3"))?, &line()?,
    ])?;
    let help = Submenu::with_items(app, "Help", true, &[
        &item("cmdkbtn", "Search commands…", keys("CmdOrCtrl+K"))?, &item("keysbtn", "Keyboard shortcuts", None)?, &item("update", "Check for updates…", None)?,
    ])?;
    let menu = Menu::new(app)?;
    if cfg!(target_os = "macos") {
        // The system expects these entries, and text fields only get copy and paste through them.
        menu.append(&Submenu::with_items(app, "Perfwright", true, &[
            &PredefinedMenuItem::about(app, None, None)?, &line()?,
            &PredefinedMenuItem::hide(app, None)?, &PredefinedMenuItem::hide_others(app, None)?, &line()?,
            &item("quit", "Quit Perfwright", keys("CmdOrCtrl+Q"))?,
        ])?)?;
        file.append_items(&[&line()?, &PredefinedMenuItem::close_window(app, None)?])?;
        edit.append_items(&[
            &line()?, &PredefinedMenuItem::cut(app, None)?, &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?, &PredefinedMenuItem::select_all(app, None)?,
        ])?;
        view.append(&PredefinedMenuItem::fullscreen(app, None)?)?;
    } else {
        // The predefined versions of these do nothing on Windows or Linux.
        file.append_items(&[&line()?, &item("quit", "Quit", None)?])?;
        view.append(&item("fullscreen", "Full screen", None)?)?;
        let version = format!("Perfwright {}", app.package_info().version);
        help.append_items(&[&line()?, &MenuItem::with_id(app, "version", version, false, None::<&str>)?])?;
    }
    menu.append_items(&[&file, &edit, &view, &help])?;
    Ok(menu)
}

fn main() {
    // Windows and Linux pass a double-clicked file as an argument.
    let asked = std::env::args_os().skip(1).map(PathBuf::from).filter(|p| is_project(p) && p.is_file()).collect();
    let app = tauri::Builder::default()
        .manage(Files { pending: Mutex::new(asked), ..Files::default() })
        .menu(menu)
        .on_menu_event(|app, event| {
            let id = event.id().0.as_str();
            match id {
                "quit" => run_js(app, CLOSE),
                "fullscreen" => {
                    if let Some(w) = app.get_webview_window("main") {
                        let _ = w.set_fullscreen(!w.is_fullscreen().unwrap_or(false));
                    }
                }
                // Ids are the constants above, never outside input.
                _ => run_js(app, &format!("window.perfMenu?.('{id}')")),
            }
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                run_js(window.app_handle(), CLOSE);
            }
        })
        .on_page_load(|webview, payload| {
            if payload.event() == PageLoadEvent::Finished && std::env::var_os("PERFWRIGHT_SMOKE").is_some() {
                let _ = webview.eval(SMOKE);
            }
        })
        .invoke_handler(tauri::generate_handler![
            save_file, save_bytes, print_page, smoke_report, open_dialog, pick_project, write_project,
            take_opened, open_releases, quit_app
        ])
        .build(tauri::generate_context!())
        .expect("error while running Perfwright");
    app.run(|_app, _event| {
        // macOS sends an event instead, also while the app is already running.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = _event {
            let files = _app.state::<Files>();
            let paths = urls.iter().filter_map(|u| u.to_file_path().ok()).filter(|p| is_project(p));
            files.pending.lock().unwrap_or_else(|e| e.into_inner()).extend(paths);
            run_js(_app, "window.perfPending?.()");
        }
    });
}

