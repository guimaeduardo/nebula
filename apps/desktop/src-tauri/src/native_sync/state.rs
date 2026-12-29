use std::collections::BTreeMap;
use std::fs::{self, File, OpenOptions};
use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};

use rand::RngCore;
use serde::{Deserialize, Serialize};

use super::error::{SyncError, SyncResult};
use super::path_policy::validate_relative_path;
use super::types::{is_sha256_hex, FileEntry, LocalTombstone, STATE_VERSION};

const DEVICE_ID_FILE: &str = "native-sync-device-id";
const STATE_DIRECTORY: &str = ".nebula";

fn random_hex(bytes: usize) -> String {
    let mut buffer = vec![0u8; bytes];
    rand::rngs::OsRng.fill_bytes(&mut buffer);
    buffer.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn is_device_id(value: &str) -> bool {
    value.len() == 32
        && value
            .bytes()
            .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
}

pub fn load_or_create_device_id(config_dir: &Path) -> SyncResult<String> {
    fs::create_dir_all(config_dir).map_err(|_| {
        SyncError::InvalidState(
            "Não foi possível preparar o diretório de configuração do dispositivo.".to_owned(),
        )
    })?;
    let path = config_dir.join(DEVICE_ID_FILE);
    match fs::symlink_metadata(&path) {
        Ok(metadata) => {
            if metadata.file_type().is_symlink() || !metadata.is_file() {
                return Err(SyncError::InvalidState(
                    "O identificador de dispositivo local é inválido.".to_owned(),
                ));
            }
            let mut value = String::new();
            File::open(&path)
                .and_then(|mut file| file.read_to_string(&mut value))
                .map_err(|_| {
                    SyncError::InvalidState(
                        "Não foi possível ler o identificador do dispositivo.".to_owned(),
                    )
                })?;
            let value = value.trim().to_owned();
            if !is_device_id(&value) {
                return Err(SyncError::InvalidState(
                    "O identificador de dispositivo local é inválido.".to_owned(),
                ));
            }
            Ok(value)
        }
        Err(error) if error.kind() == ErrorKind::NotFound => {
            let value = random_hex(16);
            let temporary = config_dir.join(format!(".{DEVICE_ID_FILE}.{}.tmp", random_hex(6)));
            let mut file = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&temporary)
                .map_err(|_| {
                    SyncError::InvalidState(
                        "Não foi possível gravar o identificador do dispositivo.".to_owned(),
                    )
                })?;
            file.write_all(value.as_bytes())
                .and_then(|_| file.sync_all())
                .map_err(|_| {
                    let _ = fs::remove_file(&temporary);
                    SyncError::InvalidState(
                        "Não foi possível gravar o identificador do dispositivo.".to_owned(),
                    )
                })?;
            drop(file);
            fs::rename(&temporary, &path).map_err(|_| {
                let _ = fs::remove_file(&temporary);
                SyncError::InvalidState(
                    "Não foi possível gravar o identificador do dispositivo.".to_owned(),
                )
            })?;
            Ok(value)
        }
        Err(_) => Err(SyncError::InvalidState(
            "Não foi possível inspecionar o identificador do dispositivo.".to_owned(),
        )),
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncState {
    pub version: u32,
    pub device_id: String,
    #[serde(default)]
    pub base: BTreeMap<String, FileEntry>,
    #[serde(default)]
    pub local_tombstones: BTreeMap<String, LocalTombstone>,
    pub updated_at: u64,
}

impl SyncState {
    pub fn empty(device_id: impl Into<String>) -> Self {
        Self {
            version: STATE_VERSION,
            device_id: device_id.into(),
            base: BTreeMap::new(),
            local_tombstones: BTreeMap::new(),
            updated_at: 0,
        }
    }
}

pub fn state_file_name(device_id: &str) -> SyncResult<String> {
    if !is_device_id(device_id) {
        return Err(SyncError::InvalidState(
            "O identificador de dispositivo do estado é inválido.".to_owned(),
        ));
    }
    Ok(format!("sync-state-{device_id}.json"))
}

fn validate_state(state: &SyncState, device_id: &str) -> SyncResult<()> {
    if state.version != STATE_VERSION {
        return Err(SyncError::InvalidState(format!(
            "A versão do estado de sync local não é suportada (versão {}).",
            state.version
        )));
    }
    if state.device_id != device_id {
        return Err(SyncError::InvalidState(
            "O estado de sync pertence a outro dispositivo e não será reutilizado.".to_owned(),
        ));
    }
    for (path, entry) in &state.base {
        validate_relative_path(path).map_err(|_| {
            SyncError::InvalidState("O estado de sync contém um caminho inválido.".to_owned())
        })?;
        if !is_sha256_hex(&entry.hash) || entry.hash != entry.hash.to_ascii_lowercase() {
            return Err(SyncError::InvalidState(
                "O estado de sync contém um hash inválido.".to_owned(),
            ));
        }
    }
    for (path, tombstone) in &state.local_tombstones {
        validate_relative_path(path).map_err(|_| {
            SyncError::InvalidState("O estado de sync contém um caminho inválido.".to_owned())
        })?;
        if tombstone
            .base_hash
            .as_deref()
            .is_some_and(|hash| !is_sha256_hex(hash) || hash != hash.to_ascii_lowercase())
        {
            return Err(SyncError::InvalidState(
                "O estado de sync contém um hash de tombstone inválido.".to_owned(),
            ));
        }
    }
    Ok(())
}

fn state_directory(workspace_root: &Path, create: bool) -> SyncResult<Option<PathBuf>> {
    let canonical_root = fs::canonicalize(workspace_root).map_err(|_| {
        SyncError::InvalidState("O workspace do estado de sync não é acessível.".to_owned())
    })?;
    if !canonical_root.is_dir() {
        return Err(SyncError::InvalidState(
            "O workspace do estado de sync não é um diretório.".to_owned(),
        ));
    }
    let directory = canonical_root.join(STATE_DIRECTORY);
    match fs::symlink_metadata(&directory) {
        Ok(metadata) => {
            if metadata.file_type().is_symlink() || !metadata.is_dir() {
                return Err(SyncError::InvalidState(
                    "O diretório .nebula do workspace não é seguro.".to_owned(),
                ));
            }
        }
        Err(error) if error.kind() == ErrorKind::NotFound && create => {
            match fs::create_dir(&directory) {
                Ok(()) => {}
                Err(error) if error.kind() == ErrorKind::AlreadyExists => {}
                Err(_) => {
                    return Err(SyncError::InvalidState(
                        "Não foi possível criar o diretório .nebula do workspace.".to_owned(),
                    ))
                }
            }
        }
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
        Err(_) => {
            return Err(SyncError::InvalidState(
                "Não foi possível inspecionar o diretório .nebula do workspace.".to_owned(),
            ))
        }
    }
    let canonical_directory = fs::canonicalize(&directory).map_err(|_| {
        SyncError::InvalidState(
            "Não foi possível validar o diretório de estado do sync.".to_owned(),
        )
    })?;
    if !canonical_directory.starts_with(&canonical_root) {
        return Err(SyncError::InvalidState(
            "O diretório de estado do sync escapa do workspace.".to_owned(),
        ));
    }
    Ok(Some(canonical_directory))
}

fn load_state_from_directory(directory: &Path, device_id: &str) -> SyncResult<SyncState> {
    let file_name = state_file_name(device_id)?;
    let path = directory.join(file_name);
    match fs::symlink_metadata(&path) {
        Ok(metadata) => {
            if metadata.file_type().is_symlink() || !metadata.is_file() {
                return Err(SyncError::InvalidState(
                    "O arquivo de estado do sync local é inválido.".to_owned(),
                ));
            }
        }
        Err(error) if error.kind() == ErrorKind::NotFound => {
            return Ok(SyncState::empty(device_id))
        }
        Err(_) => {
            return Err(SyncError::InvalidState(
                "Não foi possível inspecionar o estado de sync local.".to_owned(),
            ))
        }
    }
    let bytes = fs::read(&path).map_err(|_| {
        SyncError::InvalidState("Não foi possível ler o estado de sync local.".to_owned())
    })?;
    let state: SyncState = serde_json::from_slice(&bytes).map_err(|_| {
        SyncError::InvalidState(
            "O estado de sync local está corrompido; ele não será sobrescrito automaticamente."
                .to_owned(),
        )
    })?;
    validate_state(&state, device_id)?;
    Ok(state)
}

pub fn load_state(workspace_root: &Path, device_id: &str) -> SyncResult<SyncState> {
    state_file_name(device_id)?;
    match state_directory(workspace_root, false)? {
        Some(directory) => load_state_from_directory(&directory, device_id),
        None => Ok(SyncState::empty(device_id)),
    }
}

pub fn save_state(workspace_root: &Path, state: &SyncState) -> SyncResult<()> {
    validate_state(state, &state.device_id)?;
    let directory = state_directory(workspace_root, true)?.ok_or_else(|| {
        SyncError::InvalidState(
            "Não foi possível preparar o diretório de estado do sync.".to_owned(),
        )
    })?;
    let file_name = state_file_name(&state.device_id)?;
    let destination = directory.join(file_name);
    if let Ok(metadata) = fs::symlink_metadata(&destination) {
        if metadata.file_type().is_symlink() || !metadata.is_file() {
            return Err(SyncError::InvalidState(
                "O arquivo de estado do sync local é inválido.".to_owned(),
            ));
        }
    }
    let bytes = serde_json::to_vec_pretty(state).map_err(|_| {
        SyncError::InvalidState("Não foi possível serializar o estado de sync local.".to_owned())
    })?;
    let temporary = directory.join(format!(
        ".sync-state-{}.{}.tmp",
        state.device_id,
        random_hex(6)
    ));
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temporary)
        .map_err(|_| {
            SyncError::InvalidState(
                "Não foi possível criar o temporário do estado de sync.".to_owned(),
            )
        })?;
    let write_result = file
        .write_all(&bytes)
        .and_then(|_| file.sync_all())
        .map_err(|_| {
            SyncError::InvalidState("Não foi possível gravar o estado de sync local.".to_owned())
        });
    drop(file);
    if let Err(error) = write_result {
        let _ = fs::remove_file(&temporary);
        return Err(error);
    }
    if fs::rename(&temporary, &destination).is_err() {
        let _ = fs::remove_file(&temporary);
        return Err(SyncError::InvalidState(
            "Não foi possível publicar o estado de sync local.".to_owned(),
        ));
    }
    #[cfg(unix)]
    {
        if let Ok(directory_handle) = File::open(&directory) {
            let _ = directory_handle.sync_all();
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn device_id_e_estado_ficam_separados_por_dispositivo() {
        let config = tempfile::tempdir().unwrap();
        let workspace = tempfile::tempdir().unwrap();
        let first = load_or_create_device_id(config.path()).unwrap();
        let second = load_or_create_device_id(config.path()).unwrap();
        assert_eq!(first, second);
        assert!(is_device_id(&first));

        let mut state = SyncState::empty(&first);
        state.base.insert(
            "nota.md".to_owned(),
            FileEntry {
                hash: "a".repeat(64),
                mtime: 10,
                size: 2,
            },
        );
        save_state(workspace.path(), &state).unwrap();
        assert_eq!(load_state(workspace.path(), &first).unwrap(), state);
        assert_eq!(
            load_state(workspace.path(), &"b".repeat(32))
                .unwrap()
                .base
                .len(),
            0
        );
        assert_eq!(
            load_state(workspace.path(), &first).unwrap().base["nota.md"].hash,
            "a".repeat(64)
        );
    }

    #[test]
    fn estado_corrompido_nao_e_resetado() {
        let workspace = tempfile::tempdir().unwrap();
        let device = "a".repeat(32);
        let mut state = SyncState::empty(&device);
        state.updated_at = 7;
        save_state(workspace.path(), &state).unwrap();
        let path = workspace
            .path()
            .join(".nebula")
            .join(state_file_name(&device).unwrap());
        fs::write(&path, "{quebrado").unwrap();
        assert!(load_state(workspace.path(), &device).is_err());
    }

    #[test]
    fn rejeita_nebula_como_symlink() {
        #[cfg(unix)]
        {
            use std::os::unix::fs::symlink;
            let workspace = tempfile::tempdir().unwrap();
            let outside = tempfile::tempdir().unwrap();
            symlink(outside.path(), workspace.path().join(".nebula")).unwrap();
            assert!(save_state(workspace.path(), &SyncState::empty("a".repeat(32))).is_err());
            assert!(fs::read_dir(outside.path()).unwrap().next().is_none());
        }
    }
}
