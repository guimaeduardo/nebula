use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use tauri::{AppHandle, Manager, State};

use super::client::SyncClient;
use super::engine;
use super::state::load_or_create_device_id;
use super::types::{ConnectionInfo, NativeSyncRequest, SyncSummary};

#[derive(Default)]
pub struct NativeSyncState {
    locks: Mutex<HashMap<PathBuf, Arc<tokio::sync::Mutex<()>>>>,
}

impl NativeSyncState {
    fn workspace_lock(&self, workspace: &Path) -> Result<Arc<tokio::sync::Mutex<()>>, String> {
        let canonical = std::fs::canonicalize(workspace)
            .map_err(|_| "O workspace informado não existe ou não é acessível.".to_owned())?;
        let metadata = std::fs::metadata(&canonical)
            .map_err(|_| "O workspace informado não existe ou não é acessível.".to_owned())?;
        if !metadata.is_dir() {
            return Err("O caminho do workspace não é um diretório.".to_owned());
        }
        let mut locks = self
            .locks
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        Ok(Arc::clone(
            locks
                .entry(canonical)
                .or_insert_with(|| Arc::new(tokio::sync::Mutex::new(()))),
        ))
    }
}

fn device_id(app: &AppHandle) -> Result<String, String> {
    let config_dir = app
        .path()
        .app_config_dir()
        .map_err(|_| "Não foi possível localizar o diretório de configuração do app.".to_owned())?;
    load_or_create_device_id(&config_dir).map_err(|error| error.public_message())
}

fn client(request: &NativeSyncRequest) -> Result<SyncClient, String> {
    SyncClient::new(&request.server_url, &request.token).map_err(|error| error.public_message())
}

#[tauri::command]
pub async fn native_sync_test_connection(
    request: NativeSyncRequest,
) -> Result<ConnectionInfo, String> {
    let started = Instant::now();
    let client = client(&request)?;
    let manifest = client
        .fetch_manifest()
        .await
        .map_err(|error| error.public_message())?;
    Ok(ConnectionInfo {
        ok: true,
        manifest_version: manifest.version,
        generated_at: manifest.generated_at,
        files: manifest.files.len() as u32,
        tombstones: manifest.tombstones.len() as u32,
        latency_ms: started.elapsed().as_millis() as u64,
    })
}

async fn preview_inner(
    app: &AppHandle,
    state: &NativeSyncState,
    request: &NativeSyncRequest,
) -> Result<SyncSummary, String> {
    let workspace = PathBuf::from(request.workspace.trim());
    let workspace_lock = state.workspace_lock(&workspace)?;
    let _guard = workspace_lock
        .try_lock()
        .map_err(|_| "Já existe uma sincronização em andamento para este workspace.".to_owned())?;
    let device_id = device_id(app)?;
    let client = client(request)?;
    engine::preview(&workspace, &device_id, &client, engine::unix_now_ms())
        .await
        .map_err(|error| error.public_message())
}

async fn run_inner(
    app: &AppHandle,
    state: &NativeSyncState,
    request: &NativeSyncRequest,
) -> Result<SyncSummary, String> {
    let workspace = PathBuf::from(request.workspace.trim());
    let workspace_lock = state.workspace_lock(&workspace)?;
    let _guard = workspace_lock
        .try_lock()
        .map_err(|_| "Já existe uma sincronização em andamento para este workspace.".to_owned())?;
    let device_id = device_id(app)?;
    let client = client(request)?;
    engine::run(&workspace, &device_id, &client, engine::unix_now_ms())
        .await
        .map_err(|error| error.public_message())
}

#[tauri::command]
pub async fn native_sync_preview(
    app: AppHandle,
    state: State<'_, NativeSyncState>,
    request: NativeSyncRequest,
) -> Result<SyncSummary, String> {
    preview_inner(&app, &state, &request).await
}

#[tauri::command]
pub async fn native_sync_run(
    app: AppHandle,
    state: State<'_, NativeSyncState>,
    request: NativeSyncRequest,
) -> Result<SyncSummary, String> {
    run_inner(&app, &state, &request).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn bloqueia_execucao_concorrente_do_mesmo_workspace() {
        let workspace = tempfile::tempdir().unwrap();
        let state = NativeSyncState::default();
        let lock = state.workspace_lock(workspace.path()).unwrap();
        let guard = lock.try_lock().unwrap();
        let again = state.workspace_lock(workspace.path()).unwrap();
        assert!(again.try_lock().is_err());
        drop(guard);
        assert!(again.try_lock().is_ok());
    }
}
