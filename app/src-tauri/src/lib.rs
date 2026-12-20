pub mod geraet;
pub mod protokoll;
mod updates;

use tauri::{Emitter, Manager};

#[tauri::command]
async fn lesen() -> Result<geraet::Stand, String> {
    tauri::async_runtime::spawn_blocking(geraet::lies_alles)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn schreiben(
    app: tauri::AppHandle,
    neu: protokoll::Aenderung,
) -> Result<protokoll::Einstellungen, String> {
    let ordner = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("sicherungen");
    tauri::async_runtime::spawn_blocking(move || geraet::schreibe(&neu, &ordner))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn pruefe_updates() -> Result<updates::Offiziell, String> {
    tauri::async_runtime::spawn_blocking(updates::pruefe)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn oeffne_downloads() -> Result<(), String> {
    updates::oeffne()
}

pub fn start() {
    tauri::Builder::default()
        // Zwei Fenster dürfen nicht gleichzeitig auf die Maus zugreifen.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .invoke_handler(tauri::generate_handler![
            lesen,
            schreiben,
            pruefe_updates,
            oeffne_downloads
        ])
        .setup(|app| {
            let app = app.handle().clone();
            std::thread::spawn(move || {
                geraet::horche(|m| {
                    let _ = app.emit("maus", m);
                })
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("The app could not start");
}
