// The interface is the same page the browser build ships; this shell adds
// native menus and file dialogs.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{webview::PageLoadEvent, AppHandle, Manager, Runtime};

/// Asks where to save and writes there. The dialog has to be created on the main thread,
/// but waiting for it there would freeze the window (on Linux, for good).
async fn save(app: AppHandle, name: String, data: Vec<u8>) -> Result<(), String> {
    let (tx, mut rx) = tauri::async_runtime::channel(1);
    app.run_on_main_thread(move || {
        let dialog = rfd::AsyncFileDialog::new().set_file_name(name).save_file();
        tauri::async_runtime::spawn(async move { tx.send(dialog.await).await });
    })
    .map_err(|e| e.to_string())?;
    let Some(Some(file)) = rx.recv().await else {
        return Ok(()); // cancelled
    };
    std::fs::write(file.path(), data).map_err(|e| format!("Could not save {}: {e}", file.path().display()))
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

/// Called from the menu, so on the main thread.
fn open_project<R: Runtime>(app: &AppHandle<R>) {
    let dialog = rfd::AsyncFileDialog::new()
        .add_filter("Perfwright project, KiCad netlist or schematic, Wokwi diagram", &["json", "net", "kicad_sch"])
        .pick_file();
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let Some(file) = dialog.await else { return };
        let path = file.path();
        // A project is a few hundred KB at most; refuse anything far larger.
        let text = match std::fs::metadata(path) {
            Ok(m) if m.len() <= 5_000_000 => std::fs::read_to_string(path).unwrap_or_default(),
            _ => String::new(),
        };
        let name = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
        // serde_json turns both into safe JavaScript string literals.
        let quoted = |s: &str| serde_json::to_string(s).unwrap_or_default();
        run_js(&app, &format!("window.perfOpen?.({}, {})", quoted(&text), quoted(&name)));
    });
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
        &item("export-net", "Netlist…", None)?, &item("export-spice", "SPICE…", None)?,
        &item("export-bom", "Bill of materials…", None)?, &item("export-shopping", "Shopping list…", None)?,
        &item("export-wires", "Jumper list…", None)?,
        &item("export-cuts", "Wire cut sheet 1:1…", None)?,
        &item("export-kicadpcb", "KiCad PCB…", None)?, &item("export-gerber", "Gerber files…", None)?,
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
        &item("export-json", "Save project…", keys("CmdOrCtrl+S"))?,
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
        &item("cmdkbtn", "Search commands…", keys("CmdOrCtrl+K"))?, &item("keysbtn", "Keyboard shortcuts", None)?,
    ])?;
    let menu = Menu::new(app)?;
    if cfg!(target_os = "macos") {
        // The system expects these entries, and text fields only get copy and paste through them.
        menu.append(&Submenu::with_items(app, "Perfwright", true, &[
            &PredefinedMenuItem::about(app, None, None)?, &line()?,
            &PredefinedMenuItem::hide(app, None)?, &PredefinedMenuItem::hide_others(app, None)?, &line()?,
            &PredefinedMenuItem::quit(app, None)?,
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
    tauri::Builder::default()
        .menu(menu)
        .on_menu_event(|app, event| {
            let id = event.id().0.as_str();
            match id {
                "open" => open_project(app),
                "quit" => app.exit(0),
                "fullscreen" => {
                    if let Some(w) = app.get_webview_window("main") {
                        let _ = w.set_fullscreen(!w.is_fullscreen().unwrap_or(false));
                    }
                }
                // Ids are the constants above, never outside input.
                _ => run_js(app, &format!("window.perfMenu?.('{id}')")),
            }
        })
        .on_page_load(|webview, payload| {
            if payload.event() == PageLoadEvent::Finished && std::env::var_os("PERFWRIGHT_SMOKE").is_some() {
                let _ = webview.eval(SMOKE);
            }
        })
        .invoke_handler(tauri::generate_handler![save_file, save_bytes, print_page, smoke_report])
        .run(tauri::generate_context!())
        .expect("error while running Perfwright");
}

