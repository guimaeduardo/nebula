use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use rand::RngCore;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;
use tokio::sync::Notify;

const READY_PREFIX: &str = "@nebula-sidecar-ready ";
const READY_TIMEOUT: Duration = Duration::from_secs(20);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageInfo {
    base_url: String,
    access_token: String,
}

#[derive(Deserialize)]
struct ReadyPayload {
    port: u16,
}

struct Inner {
    child: Mutex<Option<CommandChild>>,
    endpoint: Mutex<Option<StorageInfo>>,
    error: Mutex<Option<String>>,
    notify: Notify,
    stopping: AtomicBool,
}

impl Default for Inner {
    fn default() -> Self {
        Self {
            child: Mutex::new(None),
            endpoint: Mutex::new(None),
            error: Mutex::new(None),
            notify: Notify::new(),
            stopping: AtomicBool::new(false),
        }
    }
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl Inner {
    fn fail(&self, message: String) {
        if self.stopping.load(Ordering::SeqCst) {
            return;
        }
        *lock(&self.endpoint) = None;
        *lock(&self.error) = Some(message);
        self.notify.notify_waiters();
    }

    fn set_ready(&self, port: u16, access_token: String) {
        *lock(&self.endpoint) = Some(StorageInfo {
            base_url: format!("http://127.0.0.1:{port}/api"),
            access_token,
        });
        *lock(&self.error) = None;
        self.notify.notify_waiters();
    }

    fn stop(&self) {
        self.stopping.store(true, Ordering::SeqCst);
        let child = lock(&self.child).take();
        if let Some(child) = child {
            let _ = child.kill();
        }
    }
}

#[derive(Clone, Default)]
pub struct SidecarState {
    inner: Arc<Inner>,
}

impl SidecarState {
    pub fn stop(&self) {
        self.inner.stop();
    }
}

fn generate_access_token() -> String {
    let mut bytes = [0_u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn workspace_directory(app: &AppHandle) -> Result<PathBuf, String> {
    #[cfg(debug_assertions)]
    if let Some(configured) = std::env::var_os("NEBULA_DESKTOP_WORKSPACE") {
        if !configured.is_empty() {
            return Ok(PathBuf::from(configured));
        }
    }

    let data_directory = app.path().app_data_dir().map_err(|error| {
        format!("Não foi possível resolver o diretório de dados do Nebula: {error}")
    })?;
    Ok(data_directory.join("workspace"))
}

fn allowed_origins() -> String {
    #[cfg(debug_assertions)]
    {
        [
            "tauri://localhost",
            "http://tauri.localhost",
            "https://tauri.localhost",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]
        .join(",")
    }
    #[cfg(not(debug_assertions))]
    {
        [
            "tauri://localhost",
            "http://tauri.localhost",
            "https://tauri.localhost",
        ]
        .join(",")
    }
}

fn handle_stdout_line(state: &Inner, line: &str, access_token: &str) {
    let line = line.trim();
    if let Some(payload) = line.strip_prefix(READY_PREFIX) {
        match serde_json::from_str::<ReadyPayload>(payload) {
            Ok(ready) if ready.port > 0 => {
                state.set_ready(ready.port, access_token.to_owned());
            }
            _ => state
                .fail("O serviço de armazenamento local enviou uma confirmação inválida.".into()),
        }
        return;
    }

    if !line.is_empty() {
        eprintln!("[nebula-sidecar] {line}");
    }
}

/// Inicia o sidecar Node já embutido pelo Tauri. O token e a porta efêmera
/// ficam apenas em memória; o frontend os obtém pelo comando `desktop_storage_info`.
pub fn start(app: AppHandle) {
    let state = app.state::<SidecarState>().inner.clone();

    let workspace = match workspace_directory(&app) {
        Ok(path) => path,
        Err(message) => {
            state.fail(message);
            return;
        }
    };
    if let Err(error) = std::fs::create_dir_all(&workspace) {
        state.fail(format!(
            "Não foi possível preparar o workspace desktop em {}: {error}",
            workspace.display()
        ));
        return;
    }

    let access_token = generate_access_token();
    let origins = allowed_origins();
    let command = match app.shell().sidecar("nebula-server") {
        Ok(command) => command
            .env("NEBULA_WORKSPACE", &workspace)
            .env("NEBULA_DESKTOP_TOKEN", &access_token)
            .env("NEBULA_DESKTOP_ORIGINS", origins)
            .env("PORT", "0"),
        Err(error) => {
            state.fail(format!(
                "Não foi possível localizar o serviço de armazenamento local: {error}"
            ));
            return;
        }
    };

    let (mut events, child) = match command.spawn() {
        Ok(spawned) => spawned,
        Err(error) => {
            state.fail(format!(
                "Não foi possível iniciar o serviço de armazenamento local: {error}"
            ));
            return;
        }
    };
    *lock(&state.child) = Some(child);

    tauri::async_runtime::spawn(async move {
        while let Some(event) = events.recv().await {
            match event {
                CommandEvent::Stdout(bytes) => {
                    let text = String::from_utf8_lossy(&bytes);
                    for line in text.lines() {
                        handle_stdout_line(&state, line, &access_token);
                    }
                }
                CommandEvent::Stderr(bytes) => {
                    let text = String::from_utf8_lossy(&bytes);
                    let text = text.trim_end();
                    if !text.is_empty() {
                        eprintln!("[nebula-sidecar] {text}");
                    }
                }
                CommandEvent::Error(error) => {
                    state.fail(format!("Erro no serviço de armazenamento local: {error}"));
                }
                CommandEvent::Terminated(payload) if !state.stopping.load(Ordering::SeqCst) => {
                    let code = payload
                        .code
                        .map_or_else(|| "desconhecido".to_owned(), |code| code.to_string());
                    state.fail(format!(
                        "O serviço de armazenamento local encerrou inesperadamente (código {code})."
                    ));
                }
                _ => {}
            }
        }
    });
}

/// Devolve o diretório real do workspace desktop para os comandos de sync
/// nativo, respeitando o override de desenvolvimento usado pelo sidecar.
#[tauri::command]
pub fn desktop_workspace_path(app: AppHandle) -> Result<String, String> {
    let workspace = workspace_directory(&app)?;
    Ok(workspace.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn desktop_storage_info(state: State<'_, SidecarState>) -> Result<StorageInfo, String> {
    let inner = state.inner.clone();
    let deadline = tokio::time::Instant::now() + READY_TIMEOUT;

    loop {
        let notified = inner.notify.notified();
        {
            let endpoint = lock(&inner.endpoint);
            if let Some(info) = endpoint.as_ref() {
                return Ok(info.clone());
            }
            if let Some(message) = lock(&inner.error).as_ref() {
                return Err(message.clone());
            }
        }

        if tokio::time::timeout_at(deadline, notified).await.is_err() {
            return Err("O serviço de armazenamento local não ficou pronto a tempo.".into());
        }
    }
}
