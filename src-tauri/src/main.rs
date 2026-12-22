// The interface is the same page the browser build ships; this shell adds
// native menus and file dialogs.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{webview::PageLoadEvent, AppHandle, Manager, Runtime};

#[tauri::command]
fn save_file(name: String, text: String) -> Result<(), String> {
    let Some(path) = rfd::FileDialog::new().set_file_name(&name).save_file() else {
        return Ok(());
    };
    std::fs::write(&path, text).map_err(|e| format!("Could not save {}: {e}", path.display()))
}

#[tauri::command]
fn save_bytes(name: String, data: Vec<u8>) -> Result<(), String> {
    let Some(path) = rfd::FileDialog::new().set_file_name(&name).save_file() else {
        return Ok(());
    };
    std::fs::write(&path, data).map_err(|e| format!("Could not save {}: {e}", path.display()))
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
    q('#tabs button[data-t="sim"]').click();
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

fn open_project<R: Runtime>(app: &AppHandle<R>) {
    let Some(path) = rfd::FileDialog::new().add_filter("Perfwright project or KiCad netlist", &["json", "net"]).pick_file() else {
        return;
    };
    // A project is a few hundred KB at most; refuse anything far larger.
    let text = match std::fs::metadata(&path) {
        Ok(m) if m.len() <= 5_000_000 => std::fs::read_to_string(&path).unwrap_or_default(),
        _ => String::new(),
    };
    // serde_json turns the text into a safe JavaScript string literal.
    let literal = serde_json::to_string(&text).unwrap_or_default();
    run_js(app, &format!("window.perfOpen?.({literal})"));
}

fn menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let item = |id: &str, text: &str, keys: Option<&str>| MenuItem::with_id(app, id, text, true, keys);
    let line = || PredefinedMenuItem::separator(app);
    let about = Submenu::with_items(app, "Perfwright", true, &[
        &PredefinedMenuItem::about(app, None, None)?, &line()?,
        &PredefinedMenuItem::hide(app, None)?, &PredefinedMenuItem::hide_others(app, None)?, &line()?,
        &PredefinedMenuItem::quit(app, None)?,
    ])?;
    let export = Submenu::with_items(app, "Export", true, &[
        &item("export-net", "Netlist…", None)?, &item("export-spice", "SPICE…", None)?,
        &item("export-bom", "Bill of materials…", None)?, &item("export-wires", "Jumper list…", None)?,
        &item("export-svg", "Board SVG…", None)?, &item("export-png", "Board PNG…", None)?,
        &item("export-sketch", "Arduino sketch…", None)?, &item("export-guide", "Build guide…", None)?, &item("export-report", "Check report…", None)?,
        &item("export-schem", "Schematic SVG…", None)?,
        &item("export-print", "Print sheet 1:1…", None)?,
    ])?;
    let file = Submenu::with_items(app, "File", true, &[
        &item("clear", "New project", Some("CmdOrCtrl+N"))?, &item("projbtn", "Projects…", Some("CmdOrCtrl+O"))?,
        &item("open", "Import file…", Some("CmdOrCtrl+Shift+O"))?,
        &item("export-json", "Save project…", Some("CmdOrCtrl+S"))?, &export, &line()?,
        &PredefinedMenuItem::close_window(app, None)?,
    ])?;
    let edit = Submenu::with_items(app, "Edit", true, &[
        &item("undo", "Undo", Some("CmdOrCtrl+Z"))?, &item("redo", "Redo", Some("CmdOrCtrl+Shift+Z"))?, &line()?,
        &PredefinedMenuItem::cut(app, None)?, &PredefinedMenuItem::copy(app, None)?,
        &PredefinedMenuItem::paste(app, None)?, &PredefinedMenuItem::select_all(app, None)?,
    ])?;
    let view = Submenu::with_items(app, "Mode", true, &[
        &item("vtop", "Top view", None)?, &item("vbot", "Solder side", None)?, &item("vsch", "Schematic", None)?, &line()?,
        &item("tab-checks", "Design", Some("CmdOrCtrl+1"))?, &item("tab-guide", "Build", Some("CmdOrCtrl+2"))?,
        &item("tab-sim", "Simulate", Some("CmdOrCtrl+3"))?, &line()?,
        &PredefinedMenuItem::fullscreen(app, None)?,
    ])?;
    let help = Submenu::with_items(app, "Help", true, &[
        &item("cmdkbtn", "Search commands…", Some("CmdOrCtrl+K"))?, &item("keysbtn", "Keyboard shortcuts", None)?,
    ])?;
    Menu::with_items(app, &[&about, &file, &edit, &view, &help])
}

fn main() {
    tauri::Builder::default()
        .menu(menu)
        .on_menu_event(|app, event| {
            let id = event.id().0.as_str();
            if id == "open" {
                open_project(app);
            } else {
                // Ids are the constants above, never outside input.
                run_js(app, &format!("window.perfMenu?.('{id}')"));
            }
        })
        .on_page_load(|webview, payload| {
            if payload.event() == PageLoadEvent::Finished && std::env::var_os("PERFWRIGHT_SMOKE").is_some() {
                let _ = webview.eval(SMOKE);
            }
        })
        .invoke_handler(tauri::generate_handler![save_file, save_bytes, smoke_report])
        .run(tauri::generate_context!())
        .expect("error while running Perfwright");
}

