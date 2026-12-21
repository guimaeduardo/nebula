mod sidecar;

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{Emitter, Manager, RunEvent, State, WindowEvent};

#[derive(Default)]
struct CloseState {
    allow_close: AtomicBool,
    frontend_ready: AtomicBool,
}

#[tauri::command]
fn desktop_frontend_ready(state: State<'_, CloseState>) {
    state.frontend_ready.store(true, Ordering::SeqCst);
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
        .manage(sidecar::SidecarState::default())
        .manage(CloseState::default())
        .invoke_handler(tauri::generate_handler![
            sidecar::desktop_storage_info,
            desktop_frontend_ready,
            desktop_confirm_close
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
