mod native_sync;
mod sidecar;

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{Emitter, Manager, RunEvent, State, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

#[derive(Default)]
struct CloseState {
    allow_close: AtomicBool,
    frontend_ready: AtomicBool,
}

#[tauri::command]
fn desktop_frontend_ready(state: State<'_, CloseState>) {
    state.frontend_ready.store(true, Ordering::SeqCst);
}

/// Abre uma URL HTTP(S) no navegador do sistema, nunca na WebView do app.
#[tauri::command]
fn desktop_open_external_url(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let parsed = tauri::Url::parse(url.trim())
        .map_err(|_| "O link externo não contém uma URL válida.".to_owned())?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Somente links HTTP ou HTTPS podem ser abertos.".to_owned());
    }
    app.opener()
        .open_url(parsed, None::<&str>)
        .map_err(|error| format!("Não foi possível abrir o link externo: {error}"))
}

/// Abre o diálogo nativo de salvar e grava o ZIP apenas no caminho escolhido.
#[tauri::command]
async fn desktop_save_backup(
    app: tauri::AppHandle,
    file_name: String,
    bytes: Vec<u8>,
) -> Result<Option<String>, String> {
    let trimmed = file_name.trim();
    let safe_name = if trimmed.is_empty()
        || trimmed.chars().any(|character| matches!(character, '/' | '\\' | '\0'))
    {
        "nebula-backup.zip".to_owned()
    } else if trimmed.to_ascii_lowercase().ends_with(".zip") {
        trimmed.to_owned()
    } else {
        format!("{trimmed}.zip")
    };

    let chosen = app
        .dialog()
        .file()
        .set_file_name(&safe_name)
        .add_filter("Backup Nebula", &["zip"])
        .blocking_save_file();

    let Some(file_path) = chosen else {
        return Ok(None);
    };
    let mut path = file_path
        .into_path()
        .map_err(|error| format!("Caminho de destino inválido: {error}"))?;
    if path.extension().is_none() {
        path.set_extension("zip");
    }
    std::fs::write(&path, bytes)
        .map_err(|error| format!("Não foi possível gravar o backup: {error}"))?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
fn desktop_confirm_close(
    window: tauri::WebviewWindow,
    state: State<'_, CloseState>,
) -> Result<(), String> {
    state.allow_close.store(true, Ordering::SeqCst);
    window.close().map_err(|error| error.to_string())
}

pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(sidecar::SidecarState::default())
        .manage(native_sync::commands::NativeSyncState::default())
        .manage(CloseState::default())
        .invoke_handler(tauri::generate_handler![
            sidecar::desktop_storage_info,
            sidecar::desktop_workspace_path,
            native_sync::commands::native_sync_test_connection,
            native_sync::commands::native_sync_preview,
            native_sync::commands::native_sync_run,
            desktop_frontend_ready,
            desktop_confirm_close,
            desktop_open_external_url,
            desktop_save_backup
        ])
        .setup(|app| {
            sidecar::start(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<CloseState>();
                if state.allow_close.load(Ordering::SeqCst) {
                    return;
                }
                // Antes de o frontend registrar o listener não há edições pendentes.
                if !state.frontend_ready.load(Ordering::SeqCst) {
                    state.allow_close.store(true, Ordering::SeqCst);
                    return;
                }
                api.prevent_close();
                let _ = window.emit("nebula:close-requested", ());
            }
        });

    let app = builder
        .build(tauri::generate_context!())
        .expect("erro ao inicializar o aplicativo Nebula");

    app.run(|app_handle, event| {
        if matches!(event, RunEvent::Exit) {
            if let Some(state) = app_handle.try_state::<sidecar::SidecarState>() {
                state.stop();
            }
        }
    });
}
