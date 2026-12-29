use std::collections::{BTreeMap, HashMap};
use std::io::ErrorKind;
use std::time::UNIX_EPOCH;

use sha2::{Digest, Sha256};
use tokio::io::AsyncReadExt;

use super::error::{SyncError, SyncResult};
use super::path_policy::{
    is_ignored_directory, validate_relative_path, WorkspacePaths, MAX_RELATIVE_PATH_LENGTH,
};
use super::types::{FileEntry, RemoteManifest, Tombstone, MANIFEST_VERSION};

const HASH_BUFFER_SIZE: usize = 64 * 1024;
const HASH_ATTEMPTS: usize = 3;

pub fn hex_encode(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut output = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        output.push(HEX[(byte >> 4) as usize] as char);
        output.push(HEX[(byte & 0x0f) as usize] as char);
    }
    output
}

pub fn mtime_millis(time: std::time::SystemTime) -> u64 {
    time.duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn changed_during_scan() -> SyncError {
    SyncError::LocalChanged
}

async fn hash_file_stable(absolute: &std::path::Path) -> SyncResult<FileEntry> {
    for _ in 0..HASH_ATTEMPTS {
        let before = tokio::fs::metadata(absolute).await.map_err(|_| {
            SyncError::Io("Não foi possível ler os metadados de um arquivo local.".to_owned())
        })?;
        if !before.is_file() {
            return Err(SyncError::InvalidPath(
                "O caminho não aponta para um arquivo regular.".to_owned(),
            ));
        }
        let before_mtime = before.modified().map(mtime_millis).map_err(|_| {
            SyncError::Io("Não foi possível ler o mtime de um arquivo local.".to_owned())
        })?;

        let mut file = tokio::fs::File::open(absolute).await.map_err(|_| {
            SyncError::Io("Não foi possível abrir um arquivo local para leitura.".to_owned())
        })?;
        let mut hasher = Sha256::new();
        let mut buffer = vec![0u8; HASH_BUFFER_SIZE];
        let mut total = 0u64;
        loop {
            let read = file
                .read(&mut buffer)
                .await
                .map_err(|_| SyncError::Io("Não foi possível ler um arquivo local.".to_owned()))?;
            if read == 0 {
                break;
            }
            hasher.update(&buffer[..read]);
            total += read as u64;
        }
        drop(file);

        let after = tokio::fs::metadata(absolute).await.map_err(|_| {
            SyncError::Io("Não foi possível reler os metadados de um arquivo local.".to_owned())
        })?;
        let after_mtime = after.modified().map(mtime_millis).map_err(|_| {
            SyncError::Io("Não foi possível reler o mtime de um arquivo local.".to_owned())
        })?;
        if before.len() == after.len() && before_mtime == after_mtime && total == after.len() {
            return Ok(FileEntry {
                hash: hex_encode(&hasher.finalize()),
                mtime: after_mtime,
                size: total,
            });
        }
    }
    Err(changed_during_scan())
}

/// Lê um arquivo específico do workspace para replanejamento. Retorna `None`
/// quando o arquivo não existe mais.
pub async fn scan_file(paths: &WorkspacePaths, relative: &str) -> SyncResult<Option<FileEntry>> {
    let relative = validate_relative_path(relative)?;
    let absolute = match paths.resolve_existing_file(&relative) {
        Ok(path) => path,
        Err(SyncError::NotFound) => return Ok(None),
        Err(error) => return Err(error),
    };
    hash_file_stable(&absolute).await.map(Some)
}

fn join_relative(directory: &str, name: &str) -> String {
    if directory.is_empty() {
        name.to_owned()
    } else {
        format!("{directory}/{name}")
    }
}

/// Varre o workspace inteiro. Qualquer falha de leitura aborta a varredura:
/// um manifesto local incompleto nunca deve ser interpretado como exclusões.
pub async fn scan_workspace(paths: &WorkspacePaths) -> SyncResult<BTreeMap<String, FileEntry>> {
    let mut files = BTreeMap::new();
    let mut directories = vec![String::new()];

    while let Some(relative_directory) = directories.pop() {
        let absolute_directory = if relative_directory.is_empty() {
            paths.root().to_path_buf()
        } else {
            paths.root().join(&relative_directory)
        };
        let mut reader = tokio::fs::read_dir(&absolute_directory)
            .await
            .map_err(|_| SyncError::Io("Não foi possível listar o workspace local.".to_owned()))?;
        let mut seen_names = HashMap::<String, String>::new();
        while let Some(entry) = reader
            .next_entry()
            .await
            .map_err(|_| SyncError::Io("Não foi possível listar o workspace local.".to_owned()))?
        {
            let name = entry.file_name().into_string().map_err(|_| {
                SyncError::Protocol(
                    "O workspace contém um nome de arquivo que não é UTF-8 e não pode ser sincronizado.".to_owned(),
                )
            })?;
            let folded_name = name.to_lowercase();
            if let Some(existing) = seen_names.get(&folded_name) {
                if existing != &name {
                    return Err(SyncError::Protocol(format!(
                        "O workspace contém caminhos que colidem sem diferenciar maiúsculas/minúsculas: \"{}\" e \"{}\".",
                        join_relative(&relative_directory, existing),
                        join_relative(&relative_directory, &name)
                    )));
                }
            } else {
                seen_names.insert(folded_name, name.clone());
            }
            let relative = join_relative(&relative_directory, &name);
            if relative.len() > MAX_RELATIVE_PATH_LENGTH {
                return Err(SyncError::InvalidPath(
                    "O workspace contém um caminho maior que o limite do sync.".to_owned(),
                ));
            }
            let metadata = tokio::fs::symlink_metadata(entry.path())
                .await
                .map_err(|error| {
                    if error.kind() == ErrorKind::NotFound {
                        changed_during_scan()
                    } else {
                        SyncError::Io("Não foi possível inspecionar um arquivo local.".to_owned())
                    }
                })?;
            let file_type = metadata.file_type();
            if file_type.is_symlink() {
                continue;
            }
            if file_type.is_dir() {
                if !is_ignored_directory(&name) {
                    directories.push(relative);
                }
                continue;
            }
            if !file_type.is_file() {
                continue;
            }
            // Aplica as mesmas exclusões e regras de nome do contrato do servidor.
            if validate_relative_path(&relative).is_err() {
                continue;
            }
            let entry_value = hash_file_stable(&entry.path()).await?;
            files.insert(relative, entry_value);
        }
    }
    Ok(files)
}

fn register_manifest_path(
    folded_paths: &mut HashMap<String, String>,
    path: &str,
) -> SyncResult<()> {
    let folded = path.to_lowercase();
    if let Some(existing) = folded_paths.get(&folded) {
        return Err(SyncError::Protocol(format!(
            "O manifesto remoto contém caminhos duplicados ou que colidem sem diferenciar maiúsculas/minúsculas: \"{}\" e \"{}\".",
            existing, path
        )));
    }
    folded_paths.insert(folded, path.to_owned());
    Ok(())
}

pub fn validate_remote_manifest(manifest: RemoteManifest) -> SyncResult<RemoteManifest> {
    if manifest.version != MANIFEST_VERSION {
        return Err(SyncError::Protocol(format!(
            "A versão do manifesto remoto não é suportada (versão {}).",
            manifest.version
        )));
    }
    let mut folded_paths = HashMap::<String, String>::new();
    let mut normalized_files = BTreeMap::new();
    for (path, entry) in manifest.files {
        let path = validate_relative_path(&path).map_err(|_| {
            SyncError::Protocol("O manifesto remoto contém um caminho inválido.".to_owned())
        })?;
        register_manifest_path(&mut folded_paths, &path)?;
        let hash = super::types::normalize_sha256(&entry.hash).ok_or_else(|| {
            SyncError::Protocol("O manifesto remoto contém um hash inválido.".to_owned())
        })?;
        normalized_files.insert(
            path,
            FileEntry {
                hash,
                mtime: entry.mtime,
                size: entry.size,
            },
        );
    }
    let mut tombstones = BTreeMap::new();
    for (path, tombstone) in manifest.tombstones {
        let path = validate_relative_path(&path).map_err(|_| {
            SyncError::Protocol("O manifesto remoto contém um tombstone inválido.".to_owned())
        })?;
        register_manifest_path(&mut folded_paths, &path)?;
        tombstones.insert(
            path,
            Tombstone {
                deleted_at: tombstone.deleted_at,
            },
        );
    }
    Ok(RemoteManifest {
        version: manifest.version,
        generated_at: manifest.generated_at,
        files: normalized_files,
        tombstones,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn manifesto_calcula_sha256_e_ignora_exclusoes_e_symlinks() {
        let workspace = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        std::fs::write(workspace.path().join("nota.md"), "conteúdo").unwrap();
        std::fs::create_dir_all(workspace.path().join("anexos")).unwrap();
        let binary: Vec<u8> = (0..8192).map(|index| (index * 31 % 256) as u8).collect();
        std::fs::write(workspace.path().join("anexos/foto.bin"), &binary).unwrap();
        std::fs::write(workspace.path().join("rascunho.tmp"), "x").unwrap();
        std::fs::create_dir_all(workspace.path().join("node_modules/pkg")).unwrap();
        std::fs::write(workspace.path().join("node_modules/pkg/a.js"), "x").unwrap();
        std::fs::create_dir_all(workspace.path().join(".nebula")).unwrap();
        std::fs::write(workspace.path().join(".nebula/state.json"), "{}").unwrap();
        std::fs::write(outside.path().join("fora.md"), "fora").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(outside.path(), workspace.path().join("link")).unwrap();

        let paths = WorkspacePaths::new(workspace.path()).unwrap();
        let files = scan_workspace(&paths).await.unwrap();
        assert_eq!(
            files.keys().cloned().collect::<Vec<_>>(),
            vec!["anexos/foto.bin".to_owned(), "nota.md".to_owned()]
        );
        let expected: String = Sha256::digest(binary)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        assert_eq!(files["anexos/foto.bin"].hash, expected);
        assert_eq!(files["anexos/foto.bin"].size, 8192);
    }

    #[tokio::test]
    async fn rejeita_colisao_de_caixa_no_workspace_e_no_manifesto_remoto() {
        #[cfg(not(windows))]
        {
            let workspace = tempfile::tempdir().unwrap();
            std::fs::write(workspace.path().join("nota.md"), "a").unwrap();
            std::fs::write(workspace.path().join("NOTA.md"), "b").unwrap();
            let paths = WorkspacePaths::new(workspace.path()).unwrap();
            let error = scan_workspace(&paths).await.unwrap_err();
            assert!(matches!(error, SyncError::Protocol(_)), "{error:?}");
        }

        let manifest = RemoteManifest {
            version: MANIFEST_VERSION,
            generated_at: "2026-01-01T00:00:00.000Z".to_owned(),
            files: BTreeMap::from([
                (
                    "Nota.md".to_owned(),
                    FileEntry {
                        hash: "a".repeat(64),
                        mtime: 1,
                        size: 1,
                    },
                ),
                (
                    "nota.md".to_owned(),
                    FileEntry {
                        hash: "b".repeat(64),
                        mtime: 2,
                        size: 1,
                    },
                ),
            ]),
            tombstones: BTreeMap::new(),
        };
        let error = validate_remote_manifest(manifest).unwrap_err();
        assert!(matches!(error, SyncError::Protocol(_)), "{error:?}");
    }
}
