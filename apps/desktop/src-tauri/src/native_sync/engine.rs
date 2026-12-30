use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, OpenOptions};
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use rand::{thread_rng, RngCore};
use sha2::{Digest, Sha256};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use super::client::SyncClient;
use super::error::{SyncError, SyncResult};
use super::manifest::{hex_encode, scan_file, scan_workspace};
use super::path_policy::{validate_relative_path, WorkspacePaths};
use super::state::{load_state, save_state, SyncState};
use super::types::{
    ConflictRecord, FileEntry, LocalTombstone, RemoteManifest, SyncIssue, SyncSummary,
};

const MAX_REPLANS: usize = 3;
const COPY_BUFFER_SIZE: usize = 64 * 1024;
/// Sentinela usada como `baseHash` quando o planejamento espera que o arquivo
/// remoto não exista. O servidor aceita qualquer hash quando o arquivo atual é
/// nulo, mas devolve 409 se outro cliente o tiver criado nesse meio-tempo.
const ABSENT_HASH: &str = "0000000000000000000000000000000000000000000000000000000000000000";

pub fn unix_now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Debug, Clone)]
enum LocalState {
    Missing,
    File(FileEntry),
    Deleted { deleted_at: u64 },
}

#[derive(Debug, Clone)]
enum RemoteState {
    Missing,
    File(FileEntry),
    Deleted,
}

#[derive(Debug, Clone)]
enum Decision {
    Skip {
        base: Option<FileEntry>,
    },
    Upload {
        entry: FileEntry,
        base_hash: String,
    },
    Download {
        entry: FileEntry,
        local_snapshot: Option<FileEntry>,
    },
    DeleteRemote {
        base_hash: String,
        deleted_at: u64,
    },
    DeleteLocal {
        local: FileEntry,
    },
    Conflict {
        local: FileEntry,
        remote: FileEntry,
        local_wins: bool,
        remote_base_hash: String,
    },
}

fn local_state_for(
    path: &str,
    local: &BTreeMap<String, FileEntry>,
    base: &BTreeMap<String, FileEntry>,
    tombstones: &BTreeMap<String, LocalTombstone>,
    now: u64,
) -> LocalState {
    if let Some(entry) = local.get(path) {
        return LocalState::File(entry.clone());
    }
    if let Some(tombstone) = tombstones.get(path) {
        return LocalState::Deleted {
            deleted_at: tombstone.deleted_at,
        };
    }
    if base.contains_key(path) {
        LocalState::Deleted { deleted_at: now }
    } else {
        LocalState::Missing
    }
}

fn remote_state_for(
    path: &str,
    remote_files: &BTreeMap<String, FileEntry>,
    remote_tombstones: &BTreeMap<String, super::types::Tombstone>,
) -> RemoteState {
    if let Some(entry) = remote_files.get(path) {
        return RemoteState::File(entry.clone());
    }
    if remote_tombstones.contains_key(path) {
        return RemoteState::Deleted;
    }
    RemoteState::Missing
}

fn effective_tombstones(
    local: &BTreeMap<String, FileEntry>,
    base: &BTreeMap<String, FileEntry>,
    existing: &BTreeMap<String, LocalTombstone>,
    now: u64,
) -> BTreeMap<String, LocalTombstone> {
    let mut result = existing.clone();
    for (path, entry) in base {
        if !local.contains_key(path) {
            result
                .entry(path.clone())
                .or_insert_with(|| LocalTombstone {
                    deleted_at: now,
                    base_hash: Some(entry.hash.clone()),
                });
        }
    }
    result
}

fn skip(base: Option<FileEntry>) -> Decision {
    Decision::Skip { base }
}

fn decide(base: Option<&FileEntry>, mut local: LocalState, mut remote: RemoteState) -> Decision {
    if let Some(base_entry) = base {
        if matches!(local, LocalState::Missing) {
            local = LocalState::Deleted { deleted_at: 0 };
        }
        // Sem tombstone explícito, um arquivo ausente no manifesto remoto não é
        // tratado como exclusão: preserva-se a base para evitar perda de dados.
        if matches!(remote, RemoteState::Missing) {
            remote = RemoteState::File(base_entry.clone());
        }

        let local_changed = match &local {
            LocalState::File(entry) => entry.hash != base_entry.hash,
            LocalState::Deleted { .. } | LocalState::Missing => true,
        };
        let remote_changed = match &remote {
            RemoteState::File(entry) => entry.hash != base_entry.hash,
            RemoteState::Deleted => true,
            RemoteState::Missing => false,
        };

        return match (local_changed, remote_changed) {
            (false, false) => skip(Some(base_entry.clone())),
            (true, false) => match (local, remote) {
                (LocalState::File(entry), RemoteState::File(remote_entry)) => Decision::Upload {
                    entry,
                    base_hash: remote_entry.hash,
                },
                (LocalState::Deleted { deleted_at }, RemoteState::File(remote_entry)) => {
                    Decision::DeleteRemote {
                        base_hash: remote_entry.hash,
                        deleted_at,
                    }
                }
                (LocalState::File(entry), RemoteState::Deleted) => Decision::Upload {
                    entry,
                    base_hash: ABSENT_HASH.to_owned(),
                },
                _ => skip(Some(base_entry.clone())),
            },
            (false, true) => {
                let local_snapshot = match &local {
                    LocalState::File(entry) => Some(entry.clone()),
                    _ => None,
                };
                match remote {
                    RemoteState::File(entry) => Decision::Download {
                        entry,
                        local_snapshot,
                    },
                    RemoteState::Deleted => match local {
                        LocalState::File(local) => Decision::DeleteLocal { local },
                        _ => skip(Some(base_entry.clone())),
                    },
                    RemoteState::Missing => skip(Some(base_entry.clone())),
                }
            }
            (true, true) => match (local, remote) {
                (LocalState::File(local_entry), RemoteState::File(remote_entry)) => {
                    if local_entry.hash == remote_entry.hash {
                        skip(Some(local_entry))
                    } else {
                        let local_wins = local_entry.mtime >= remote_entry.mtime;
                        Decision::Conflict {
                            local: local_entry,
                            remote: remote_entry.clone(),
                            local_wins,
                            remote_base_hash: remote_entry.hash,
                        }
                    }
                }
                (LocalState::File(local_entry), RemoteState::Deleted) => {
                    // O hash local difere da base: é uma edição ainda não sincronizada.
                    // Preserva o arquivo e recria no servidor, sem comparar mtime com deletedAt.
                    Decision::Upload {
                        entry: local_entry,
                        base_hash: ABSENT_HASH.to_owned(),
                    }
                }
                (LocalState::Deleted { deleted_at }, RemoteState::File(remote_entry)) => {
                    if remote_entry.mtime > deleted_at {
                        Decision::Download {
                            entry: remote_entry,
                            local_snapshot: None,
                        }
                    } else {
                        Decision::DeleteRemote {
                            base_hash: remote_entry.hash.clone(),
                            deleted_at,
                        }
                    }
                }
                _ => skip(None),
            },
        };
    }

    match (local, remote) {
        (LocalState::Missing, RemoteState::Missing) => skip(None),
        (LocalState::Missing, RemoteState::Deleted) => skip(None),
        (LocalState::Deleted { .. }, RemoteState::Missing)
        | (LocalState::Deleted { .. }, RemoteState::Deleted) => skip(None),
        (LocalState::File(entry), RemoteState::Missing) => Decision::Upload {
            entry,
            base_hash: ABSENT_HASH.to_owned(),
        },
        (LocalState::Missing, RemoteState::File(entry)) => Decision::Download {
            entry,
            local_snapshot: None,
        },
        (LocalState::File(local_entry), RemoteState::File(remote_entry)) => {
            if local_entry.hash == remote_entry.hash {
                skip(Some(local_entry))
            } else {
                let local_wins = local_entry.mtime >= remote_entry.mtime;
                Decision::Conflict {
                    local: local_entry,
                    remote: remote_entry.clone(),
                    local_wins,
                    remote_base_hash: remote_entry.hash,
                }
            }
        }
        (LocalState::File(local_entry), RemoteState::Deleted) => {
            // Sem base e com arquivo local presente: preserva e envia ao servidor.
            Decision::Upload {
                entry: local_entry,
                base_hash: ABSENT_HASH.to_owned(),
            }
        }
        (LocalState::Deleted { deleted_at }, RemoteState::File(remote_entry)) => {
            if remote_entry.mtime > deleted_at {
                Decision::Download {
                    entry: remote_entry,
                    local_snapshot: None,
                }
            } else {
                Decision::DeleteRemote {
                    base_hash: remote_entry.hash,
                    deleted_at,
                }
            }
        }
    }
}

fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    (y + if m <= 2 { 1 } else { 0 }, m as u32, d as u32)
}

pub fn format_conflict_timestamp(epoch_ms: u64) -> String {
    let total_seconds = (epoch_ms / 1000) as i64;
    let days = total_seconds.div_euclid(86_400);
    let seconds_of_day = total_seconds.rem_euclid(86_400);
    let (year, month, day) = civil_from_days(days);
    let hour = seconds_of_day / 3_600;
    let minute = (seconds_of_day % 3_600) / 60;
    let second = seconds_of_day % 60;
    format!("{year:04}{month:02}{day:02}-{hour:02}{minute:02}{second:02}")
}

fn split_extension(file_name: &str) -> (&str, Option<&str>) {
    match file_name.rsplit_once('.') {
        Some((stem, extension)) if !stem.is_empty() && !extension.is_empty() => {
            (stem, Some(extension))
        }
        _ => (file_name, None),
    }
}

pub fn conflict_path_for(original: &str, timestamp_ms: u64, occupied: &BTreeSet<String>) -> String {
    let timestamp = format_conflict_timestamp(timestamp_ms);
    let (directory, file_name) = match original.rsplit_once('/') {
        Some((directory, file_name)) => (Some(directory), file_name),
        None => (None, original),
    };
    let (stem, extension) = split_extension(file_name);
    let extension_suffix = extension
        .map(|value| format!(".{value}"))
        .unwrap_or_default();
    for ordinal in 1u32.. {
        let disambiguator = if ordinal == 1 {
            String::new()
        } else {
            format!("-{ordinal}")
        };
        let candidate_name =
            format!("{stem}.conflict-{timestamp}{disambiguator}{extension_suffix}");
        let candidate = match directory {
            Some(directory) => format!("{directory}/{candidate_name}"),
            None => candidate_name,
        };
        let folded_candidate = candidate.to_lowercase();
        let collides = occupied
            .iter()
            .any(|existing| existing.to_lowercase() == folded_candidate);
        if validate_relative_path(&candidate).is_ok() && !collides {
            return candidate;
        }
    }
    unreachable!("a busca por nome de conflito é infinita")
}

fn path_union(
    local: &BTreeMap<String, FileEntry>,
    base: &BTreeMap<String, FileEntry>,
    remote_files: &BTreeMap<String, FileEntry>,
    remote_tombstones: &BTreeMap<String, super::types::Tombstone>,
    local_tombstones: &BTreeMap<String, LocalTombstone>,
) -> BTreeSet<String> {
    local
        .keys()
        .chain(base.keys())
        .chain(remote_files.keys())
        .chain(remote_tombstones.keys())
        .chain(local_tombstones.keys())
        .cloned()
        .collect()
}

fn occupied_paths(
    local: &BTreeMap<String, FileEntry>,
    remote_files: &BTreeMap<String, FileEntry>,
) -> BTreeSet<String> {
    local.keys().chain(remote_files.keys()).cloned().collect()
}

fn ensure_no_case_collisions<'a>(
    paths: impl IntoIterator<Item = &'a str>,
) -> SyncResult<()> {
    let mut seen = BTreeMap::<String, &'a str>::new();
    for path in paths {
        let folded = path.to_lowercase();
        if let Some(existing) = seen.get(&folded) {
            if *existing != path {
                return Err(SyncError::Protocol(format!(
                    "Há caminhos que colidem sem diferenciar maiúsculas/minúsculas: \"{}\" e \"{}\".",
                    existing, path
                )));
            }
        } else {
            seen.insert(folded, path);
        }
    }
    Ok(())
}

fn add_conflict_counts(summary: &mut SyncSummary, local_wins: bool) {
    if local_wins {
        summary.uploaded += 2;
        summary.downloaded += 1;
    } else {
        summary.downloaded += 1;
        summary.uploaded += 1;
    }
}

fn record_issue(summary: &mut SyncSummary, path: Option<&str>, error: &SyncError) {
    summary.errors.push(SyncIssue::new(
        path.map(str::to_owned),
        error.code(),
        error.public_message(),
    ));
}

pub async fn preview(
    workspace: &Path,
    device_id: &str,
    client: &SyncClient,
    now: u64,
) -> SyncResult<SyncSummary> {
    let started = Instant::now();
    let paths = WorkspacePaths::new(workspace)?;
    let state = load_state(paths.root(), device_id)?;
    let remote = client.fetch_manifest().await?;
    let local = scan_workspace(&paths).await?;
    ensure_no_case_collisions(
        local
            .keys()
            .chain(state.base.keys())
            .chain(state.local_tombstones.keys())
            .chain(remote.files.keys())
            .chain(remote.tombstones.keys())
            .map(String::as_str),
    )?;
    let local_tombstones = effective_tombstones(&local, &state.base, &state.local_tombstones, now);
    let mut occupied = occupied_paths(&local, &remote.files);
    let all_paths = path_union(
        &local,
        &state.base,
        &remote.files,
        &remote.tombstones,
        &local_tombstones,
    );
    let mut summary = SyncSummary::new(true);

    for path in all_paths {
        let local_state = local_state_for(&path, &local, &state.base, &local_tombstones, now);
        let remote_state = remote_state_for(&path, &remote.files, &remote.tombstones);
        match decide(state.base.get(&path), local_state, remote_state) {
            Decision::Skip { .. } => summary.skipped += 1,
            Decision::Upload { .. } => summary.uploaded += 1,
            Decision::Download { .. } => summary.downloaded += 1,
            Decision::DeleteRemote { .. } => summary.deleted_remote += 1,
            Decision::DeleteLocal { .. } => summary.deleted_local += 1,
            Decision::Conflict { local_wins, .. } => {
                let conflict_path = conflict_path_for(&path, now, &occupied);
                occupied.insert(conflict_path.clone());
                summary.conflicts.push(ConflictRecord {
                    original_path: path,
                    conflict_path,
                });
                add_conflict_counts(&mut summary, local_wins);
            }
        }
    }
    summary.duration_ms = started.elapsed().as_millis() as u64;
    Ok(summary)
}

#[derive(Debug, Default)]
struct ExecutionOutcome {
    base_updates: Vec<(String, Option<FileEntry>)>,
    local_updates: Vec<(String, Option<FileEntry>)>,
    remote_updates: Vec<(String, Option<FileEntry>)>,
    remote_tombstone_updates: Vec<(String, Option<u64>)>,
    conflict: Option<ConflictRecord>,
    uploaded: u32,
    downloaded: u32,
    deleted_local: u32,
    deleted_remote: u32,
    skipped: u32,
}

struct TempGuard {
    path: PathBuf,
}

impl Drop for TempGuard {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.path);
    }
}

fn temp_path_in(parent: &Path) -> PathBuf {
    let mut random = [0u8; 8];
    thread_rng().fill_bytes(&mut random);
    parent.join(format!(".nebula-sync-{}.tmp", hex_encode(&random)))
}

fn sync_parent(path: &Path) {
    #[cfg(unix)]
    if let Some(parent) = path.parent() {
        if let Ok(directory) = fs::File::open(parent) {
            let _ = directory.sync_all();
        }
    }
    #[cfg(not(unix))]
    let _ = path;
}

fn set_file_mtime(path: &Path, epoch_ms: u64) -> SyncResult<()> {
    let file = OpenOptions::new().write(true).open(path).map_err(|_| {
        SyncError::Io("Não foi possível ajustar o mtime do arquivo local.".to_owned())
    })?;
    file.set_modified(UNIX_EPOCH + Duration::from_millis(epoch_ms))
        .map_err(|_| {
            SyncError::Io("Não foi possível ajustar o mtime do arquivo local.".to_owned())
        })?;
    file.sync_all()
        .map_err(|_| SyncError::Io("Não foi possível finalizar o arquivo local.".to_owned()))
}

fn publish_no_clobber(temporary: &Path, destination: &Path) -> SyncResult<()> {
    match fs::hard_link(temporary, destination) {
        Ok(()) => {
            let _ = fs::remove_file(temporary);
            sync_parent(destination);
            Ok(())
        }
        Err(error) if error.kind() == ErrorKind::AlreadyExists => {
            Err(SyncError::ConflictUnresolved)
        }
        Err(link_error) => {
            // Fallback para sistemas de arquivos sem hard links (FAT/exFAT,
            // alguns compartilhamentos Windows), sempre sem sobrescrever o destino.
            let mut source = fs::File::open(temporary).map_err(|open_error| {
                SyncError::Io(format!(
                    "Não foi possível abrir a cópia temporária do conflito após falha de hard_link ({link_error}); erro ao abrir: {open_error}."
                ))
            })?;
            let modified = source
                .metadata()
                .ok()
                .and_then(|metadata| metadata.modified().ok());
            let mut target = match OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(destination)
            {
                Ok(file) => file,
                Err(error) if error.kind() == ErrorKind::AlreadyExists => {
                    return Err(SyncError::ConflictUnresolved)
                }
                Err(open_error) => {
                    return Err(SyncError::Io(format!(
                        "Não foi possível publicar a cópia de conflito: hard_link falhou ({link_error}) e a criação do destino falhou ({open_error})."
                    )));
                }
            };
            let copy_result = std::io::copy(&mut source, &mut target).and_then(|_| {
                if let Some(modified) = modified {
                    target.set_modified(modified)?;
                }
                target.sync_all()
            });
            if let Err(copy_error) = copy_result {
                drop(target);
                let _ = fs::remove_file(destination);
                return Err(SyncError::Io(format!(
                    "Não foi possível gravar a cópia de conflito via fallback após falha de hard_link ({link_error}): {copy_error}."
                )));
            }
            drop(target);
            let _ = fs::remove_file(temporary);
            sync_parent(destination);
            Ok(())
        }
    }
}

fn replace_atomically(temporary: &Path, destination: &Path) -> SyncResult<()> {
    fs::rename(temporary, destination).map_err(|_| {
        SyncError::Io("Não foi possível publicar o arquivo no workspace.".to_owned())
    })?;
    sync_parent(destination);
    Ok(())
}

async fn download_to_temp(
    client: &SyncClient,
    relative: &str,
    temporary: &Path,
    expected: &FileEntry,
) -> SyncResult<()> {
    let body = client.download_to(relative, temporary).await?;
    if body.hash != expected.hash
        || body.size != expected.size
        || body.mtime.is_some_and(|mtime| mtime != expected.mtime)
    {
        let _ = fs::remove_file(temporary);
        return Err(SyncError::RemoteChanged);
    }
    set_file_mtime(temporary, expected.mtime)?;
    Ok(())
}

async fn copy_local_to_temp(
    source: &Path,
    temporary: &Path,
    expected: &FileEntry,
) -> SyncResult<()> {
    let mut input = match tokio::fs::File::open(source).await {
        Ok(file) => file,
        Err(error) if error.kind() == ErrorKind::NotFound => return Err(SyncError::LocalChanged),
        Err(_) => {
            return Err(SyncError::Io(
                "Não foi possível abrir o arquivo local para cópia.".to_owned(),
            ))
        }
    };
    let mut output = tokio::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(temporary)
        .await
        .map_err(|_| {
            SyncError::Io("Não foi possível criar o temporário da cópia de conflito.".to_owned())
        })?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; COPY_BUFFER_SIZE];
    let mut total = 0u64;
    loop {
        let read = match input.read(&mut buffer).await {
            Ok(read) => read,
            Err(_) => {
                drop(output);
                let _ = tokio::fs::remove_file(temporary).await;
                return Err(SyncError::Io(
                    "Não foi possível ler o arquivo local para cópia.".to_owned(),
                ));
            }
        };
        if read == 0 {
            break;
        }
        if output.write_all(&buffer[..read]).await.is_err() {
            drop(output);
            let _ = tokio::fs::remove_file(temporary).await;
            return Err(SyncError::Io(
                "Não foi possível gravar a cópia de conflito.".to_owned(),
            ));
        }
        hasher.update(&buffer[..read]);
        total += read as u64;
    }
    if output.sync_all().await.is_err() {
        drop(output);
        let _ = tokio::fs::remove_file(temporary).await;
        return Err(SyncError::Io(
            "Não foi possível finalizar a cópia de conflito.".to_owned(),
        ));
    }
    drop(output);
    if hex_encode(&hasher.finalize()) != expected.hash || total != expected.size {
        let _ = fs::remove_file(temporary);
        return Err(SyncError::LocalChanged);
    }
    set_file_mtime(temporary, expected.mtime)?;
    Ok(())
}

async fn upload_path(
    client: &SyncClient,
    paths: &WorkspacePaths,
    relative: &str,
    entry: &FileEntry,
    base_hash: Option<&str>,
) -> SyncResult<FileEntry> {
    let absolute = match paths.resolve_existing_file(relative) {
        Ok(path) => path,
        Err(SyncError::NotFound) => return Err(SyncError::LocalChanged),
        Err(error) => return Err(error),
    };
    client
        .upload_file(relative, &absolute, base_hash, &entry.hash, entry.mtime)
        .await
}

async fn verify_local_snapshot(
    paths: &WorkspacePaths,
    relative: &str,
    expected: Option<&FileEntry>,
) -> SyncResult<()> {
    let current = scan_file(paths, relative).await?;
    match (expected, current) {
        (None, None) => Ok(()),
        (Some(expected), Some(current))
            if expected.hash == current.hash && expected.size == current.size =>
        {
            Ok(())
        }
        _ => Err(SyncError::LocalChanged),
    }
}

async fn execute_action(
    path: &str,
    decision: Decision,
    conflict_path: Option<&str>,
    client: &SyncClient,
    paths: &WorkspacePaths,
) -> SyncResult<ExecutionOutcome> {
    match decision {
        Decision::Skip { base, .. } => Ok(ExecutionOutcome {
            base_updates: vec![(path.to_owned(), base)],
            skipped: 1,
            ..ExecutionOutcome::default()
        }),
        Decision::Upload { entry, base_hash } => {
            let uploaded = upload_path(client, paths, path, &entry, Some(&base_hash)).await?;
            Ok(ExecutionOutcome {
                base_updates: vec![(path.to_owned(), Some(uploaded.clone()))],
                remote_updates: vec![(path.to_owned(), Some(uploaded))],
                remote_tombstone_updates: vec![(path.to_owned(), None)],
                uploaded: 1,
                ..ExecutionOutcome::default()
            })
        }
        Decision::Download {
            entry,
            local_snapshot,
        } => {
            verify_local_snapshot(paths, path, local_snapshot.as_ref()).await?;
            let destination = paths.resolve_for_write(path)?;
            let parent = destination.parent().ok_or_else(|| {
                SyncError::InvalidPath("O destino do download não tem diretório pai.".to_owned())
            })?;
            let temporary = temp_path_in(parent);
            let _guard = TempGuard {
                path: temporary.clone(),
            };
            download_to_temp(client, path, &temporary, &entry).await?;
            // O arquivo local pode ter mudado durante o download: nesse caso o
            // chamador reconsulta e transforma a disputa em conflito explícito.
            verify_local_snapshot(paths, path, local_snapshot.as_ref()).await?;
            // Revalida o confinamento imediatamente antes da publicação.
            let destination = paths.resolve_for_write(path)?;
            replace_atomically(&temporary, &destination)?;
            Ok(ExecutionOutcome {
                base_updates: vec![(path.to_owned(), Some(entry.clone()))],
                local_updates: vec![(path.to_owned(), Some(entry))],
                downloaded: 1,
                ..ExecutionOutcome::default()
            })
        }
        Decision::DeleteRemote {
            base_hash,
            deleted_at,
        } => {
            client
                .delete_file(path, deleted_at, Some(&base_hash))
                .await?;
            Ok(ExecutionOutcome {
                base_updates: vec![(path.to_owned(), None)],
                remote_updates: vec![(path.to_owned(), None)],
                remote_tombstone_updates: vec![(path.to_owned(), Some(deleted_at))],
                deleted_remote: 1,
                ..ExecutionOutcome::default()
            })
        }
        Decision::DeleteLocal { local } => {
            verify_local_snapshot(paths, path, Some(&local)).await?;
            let absolute = match paths.resolve_existing_file(path) {
                Ok(absolute) => Some(absolute),
                Err(SyncError::NotFound) => None,
                Err(error) => return Err(error),
            };
            if let Some(absolute) = absolute {
                match fs::remove_file(&absolute) {
                    Ok(()) => sync_parent(&absolute),
                    Err(error) if error.kind() == ErrorKind::NotFound => {}
                    Err(_) => {
                        return Err(SyncError::Io(
                            "Não foi possível remover o arquivo local excluído.".to_owned(),
                        ))
                    }
                }
            }
            Ok(ExecutionOutcome {
                base_updates: vec![(path.to_owned(), None)],
                local_updates: vec![(path.to_owned(), None)],
                deleted_local: 1,
                ..ExecutionOutcome::default()
            })
        }
        Decision::Conflict {
            local,
            remote,
            local_wins,
            remote_base_hash,
        } => {
            let conflict_path = conflict_path.ok_or_else(|| {
                SyncError::Protocol("Faltou o caminho da cópia de conflito.".to_owned())
            })?;
            if local_wins {
                // 1. Preserva o conteúdo remoto perdedor localmente (download em streaming).
                let conflict_destination = paths.resolve_for_write(conflict_path)?;
                let conflict_parent = conflict_destination.parent().ok_or_else(|| {
                    SyncError::InvalidPath(
                        "O destino do conflito não tem diretório pai.".to_owned(),
                    )
                })?;
                let temporary = temp_path_in(conflict_parent);
                let _guard = TempGuard {
                    path: temporary.clone(),
                };
                download_to_temp(client, path, &temporary, &remote).await?;
                let conflict_destination = paths.resolve_for_write(conflict_path)?;
                publish_no_clobber(&temporary, &conflict_destination)?;

                // 2. O vencedor local ocupa o caminho original no servidor.
                let original =
                    upload_path(client, paths, path, &local, Some(&remote_base_hash)).await?;

                // 3. A cópia perdedora também é sincronizada para não se perder no servidor.
                let conflict_uploaded =
                    upload_path(client, paths, conflict_path, &remote, Some(ABSENT_HASH)).await?;

                Ok(ExecutionOutcome {
                    base_updates: vec![
                        (path.to_owned(), Some(original.clone())),
                        (conflict_path.to_owned(), Some(conflict_uploaded.clone())),
                    ],
                    local_updates: vec![(conflict_path.to_owned(), Some(remote.clone()))],
                    remote_updates: vec![
                        (path.to_owned(), Some(original)),
                        (conflict_path.to_owned(), Some(conflict_uploaded)),
                    ],
                    remote_tombstone_updates: vec![
                        (path.to_owned(), None),
                        (conflict_path.to_owned(), None),
                    ],
                    conflict: Some(ConflictRecord {
                        original_path: path.to_owned(),
                        conflict_path: conflict_path.to_owned(),
                    }),
                    uploaded: 2,
                    downloaded: 1,
                    ..ExecutionOutcome::default()
                })
            } else {
                let original_destination = paths.resolve_for_write(path)?;
                let original_parent = original_destination.parent().ok_or_else(|| {
                    SyncError::InvalidPath("O destino original não tem diretório pai.".to_owned())
                })?;
                let conflict_destination = paths.resolve_for_write(conflict_path)?;
                let conflict_parent = conflict_destination.parent().ok_or_else(|| {
                    SyncError::InvalidPath(
                        "O destino do conflito não tem diretório pai.".to_owned(),
                    )
                })?;

                // 1. Copia o perdedor local para um temporário com o mtime original.
                let loser_temporary = temp_path_in(conflict_parent);
                let _loser_guard = TempGuard {
                    path: loser_temporary.clone(),
                };
                copy_local_to_temp(&original_destination, &loser_temporary, &local).await?;
                let conflict_destination = paths.resolve_for_write(conflict_path)?;
                publish_no_clobber(&loser_temporary, &conflict_destination)?;

                // 2. Baixa o vencedor remoto e só então substitui o original.
                let winner_temporary = temp_path_in(original_parent);
                let _winner_guard = TempGuard {
                    path: winner_temporary.clone(),
                };
                download_to_temp(client, path, &winner_temporary, &remote).await?;
                verify_local_snapshot(paths, path, Some(&local)).await?;
                let original_destination = paths.resolve_for_write(path)?;
                replace_atomically(&winner_temporary, &original_destination)?;

                // 3. Sincroniza a cópia perdedora preservada localmente.
                let conflict_uploaded =
                    upload_path(client, paths, conflict_path, &local, Some(ABSENT_HASH)).await?;

                Ok(ExecutionOutcome {
                    base_updates: vec![
                        (path.to_owned(), Some(remote.clone())),
                        (conflict_path.to_owned(), Some(conflict_uploaded.clone())),
                    ],
                    local_updates: vec![
                        (path.to_owned(), Some(remote.clone())),
                        (conflict_path.to_owned(), Some(local.clone())),
                    ],
                    remote_updates: vec![(conflict_path.to_owned(), Some(conflict_uploaded))],
                    remote_tombstone_updates: vec![(conflict_path.to_owned(), None)],
                    conflict: Some(ConflictRecord {
                        original_path: path.to_owned(),
                        conflict_path: conflict_path.to_owned(),
                    }),
                    uploaded: 1,
                    downloaded: 1,
                    ..ExecutionOutcome::default()
                })
            }
        }
    }
}

fn is_replan_error(error: &SyncError) -> bool {
    matches!(
        error,
        SyncError::Conflict { .. } | SyncError::RemoteChanged | SyncError::LocalChanged
    )
}

fn is_fatal_error(error: &SyncError) -> bool {
    matches!(
        error,
        SyncError::Unauthorized | SyncError::Unavailable | SyncError::Network
    )
}

fn apply_base_update(state: &mut SyncState, path: &str, value: Option<FileEntry>) -> bool {
    let previous = state.base.get(path).cloned();
    if previous == value {
        return false;
    }
    match value {
        Some(entry) => {
            state.base.insert(path.to_owned(), entry);
        }
        None => {
            state.base.remove(path);
        }
    }
    true
}

fn apply_outcome(
    state: &mut SyncState,
    local: &mut BTreeMap<String, FileEntry>,
    remote_files: &mut BTreeMap<String, FileEntry>,
    remote_tombstones: &mut BTreeMap<String, super::types::Tombstone>,
    processed_path: &str,
    outcome: ExecutionOutcome,
) -> bool {
    let mut state_dirty = false;
    for (path, value) in outcome.base_updates {
        if apply_base_update(state, &path, value) {
            state_dirty = true;
        }
    }
    if state.local_tombstones.remove(processed_path).is_some() {
        state_dirty = true;
    }
    for (path, value) in outcome.local_updates {
        match value {
            Some(entry) => {
                local.insert(path, entry);
            }
            None => {
                local.remove(&path);
            }
        }
    }
    for (path, value) in outcome.remote_updates {
        match value {
            Some(entry) => {
                remote_files.insert(path, entry);
            }
            None => {
                remote_files.remove(&path);
            }
        }
    }
    for (path, deleted_at) in outcome.remote_tombstone_updates {
        match deleted_at {
            Some(deleted_at) => {
                remote_tombstones.insert(path, super::types::Tombstone { deleted_at });
            }
            None => {
                remote_tombstones.remove(&path);
            }
        }
    }
    state_dirty
}

pub async fn run(
    workspace: &Path,
    device_id: &str,
    client: &SyncClient,
    now: u64,
) -> SyncResult<SyncSummary> {
    let started = Instant::now();
    let paths = WorkspacePaths::new(workspace)?;
    let mut state = load_state(paths.root(), device_id)?;
    let remote: RemoteManifest = client.fetch_manifest().await?;
    let mut remote_files = remote.files;
    let mut remote_tombstones = remote.tombstones;
    let mut local = scan_workspace(&paths).await?;
    ensure_no_case_collisions(
        local
            .keys()
            .chain(state.base.keys())
            .chain(state.local_tombstones.keys())
            .chain(remote_files.keys())
            .chain(remote_tombstones.keys())
            .map(String::as_str),
    )?;

    let effective = effective_tombstones(&local, &state.base, &state.local_tombstones, now);
    if effective != state.local_tombstones {
        state.local_tombstones = effective;
        state.updated_at = now;
        save_state(paths.root(), &state)?;
    }

    let all_paths = path_union(
        &local,
        &state.base,
        &remote_files,
        &remote_tombstones,
        &state.local_tombstones,
    );
    let mut summary = SyncSummary::new(false);

    'paths: for path in all_paths {
        let mut replans = 0usize;
        loop {
            let local_state =
                local_state_for(&path, &local, &state.base, &state.local_tombstones, now);
            let remote_state = remote_state_for(&path, &remote_files, &remote_tombstones);
            let decision = decide(state.base.get(&path), local_state, remote_state);
            let conflict_path = if matches!(decision, Decision::Conflict { .. }) {
                let occupied = occupied_paths(&local, &remote_files);
                Some(conflict_path_for(&path, now, &occupied))
            } else {
                None
            };

            match execute_action(&path, decision, conflict_path.as_deref(), client, &paths).await {
                Ok(outcome) => {
                    let conflict = outcome.conflict.clone();
                    summary.uploaded += outcome.uploaded;
                    summary.downloaded += outcome.downloaded;
                    summary.deleted_local += outcome.deleted_local;
                    summary.deleted_remote += outcome.deleted_remote;
                    summary.skipped += outcome.skipped;
                    if let Some(conflict) = conflict {
                        summary.conflicts.push(conflict);
                    }
                    let dirty = apply_outcome(
                        &mut state,
                        &mut local,
                        &mut remote_files,
                        &mut remote_tombstones,
                        &path,
                        outcome,
                    );
                    if dirty {
                        state.updated_at = now;
                        if let Err(error) = save_state(paths.root(), &state) {
                            record_issue(&mut summary, Some(&path), &error);
                            break 'paths;
                        }
                    }
                    break;
                }
                Err(error) if is_replan_error(&error) && replans < MAX_REPLANS => {
                    replans += 1;
                    let manifest = match client.fetch_manifest().await {
                        Ok(manifest) => manifest,
                        Err(error) => {
                            record_issue(&mut summary, Some(&path), &error);
                            if is_fatal_error(&error) {
                                break 'paths;
                            }
                            break;
                        }
                    };
                    remote_files = manifest.files;
                    remote_tombstones = manifest.tombstones;
                    match scan_file(&paths, &path).await {
                        Ok(Some(entry)) => {
                            local.insert(path.clone(), entry);
                        }
                        Ok(None) => {
                            let had_local_file = local.remove(&path).is_some();
                            let tracks_deletion = state.base.contains_key(&path)
                                || state.local_tombstones.contains_key(&path);
                            if tracks_deletion
                                && (had_local_file || !state.local_tombstones.contains_key(&path))
                            {
                                state.local_tombstones.insert(
                                    path.clone(),
                                    LocalTombstone {
                                        deleted_at: now,
                                        base_hash: state
                                            .base
                                            .get(&path)
                                            .map(|entry| entry.hash.clone()),
                                    },
                                );
                                state.updated_at = now;
                                if let Err(error) = save_state(paths.root(), &state) {
                                    record_issue(&mut summary, Some(&path), &error);
                                    break 'paths;
                                }
                            }
                        }
                        Err(error) => {
                            record_issue(&mut summary, Some(&path), &error);
                            if is_fatal_error(&error) {
                                break 'paths;
                            }
                            break;
                        }
                    }
                }
                Err(error) => {
                    record_issue(&mut summary, Some(&path), &error);
                    if is_fatal_error(&error) {
                        break 'paths;
                    }
                    break;
                }
            }
        }
    }

    summary.duration_ms = started.elapsed().as_millis() as u64;
    Ok(summary)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(hash: &str, mtime: u64) -> FileEntry {
        FileEntry {
            hash: hash.repeat(64),
            mtime,
            size: 10,
        }
    }

    #[test]
    fn formata_timestamp_utc() {
        assert_eq!(format_conflict_timestamp(0), "19700101-000000");
        assert_eq!(
            format_conflict_timestamp(1_700_000_000_123),
            "20231114-221320"
        );
    }

    #[test]
    fn gera_nome_de_conflito_com_e_sem_extensao() {
        let occupied = BTreeSet::new();
        assert_eq!(
            conflict_path_for("notas/ideia.md", 0, &occupied),
            "notas/ideia.conflict-19700101-000000.md"
        );
        assert_eq!(
            conflict_path_for("LEIAME", 0, &occupied),
            "LEIAME.conflict-19700101-000000"
        );
        let occupied: BTreeSet<String> = ["notas/ideia.conflict-19700101-000000.md".to_owned()]
            .into_iter()
            .collect();
        assert_eq!(
            conflict_path_for("notas/ideia.md", 0, &occupied),
            "notas/ideia.conflict-19700101-000000-2.md"
        );
    }

    #[test]
    fn diff_tres_vias_cobre_criacao_edicao_e_exclusao() {
        // Criação unilateral local -> upload; criação remota -> download.
        assert!(matches!(
            decide(None, LocalState::Missing, RemoteState::Missing),
            Decision::Skip { base: None }
        ));
        match decide(None, LocalState::File(entry("a", 2)), RemoteState::Missing) {
            Decision::Upload { base_hash, .. } => assert_eq!(base_hash, ABSENT_HASH),
            other => panic!("esperava upload, veio {other:?}"),
        }
        assert!(matches!(
            decide(None, LocalState::Missing, RemoteState::File(entry("b", 2))),
            Decision::Download { .. }
        ));

        let base = entry("a", 1);
        // Edição unilateral local com base -> upload condicionado ao hash remoto.
        match decide(
            Some(&base),
            LocalState::File(entry("b", 2)),
            RemoteState::File(base.clone()),
        ) {
            Decision::Upload { base_hash, .. } => assert_eq!(base_hash, base.hash),
            other => panic!("esperava upload, veio {other:?}"),
        }
        // Exclusão local contra remoto inalterado -> delete remoto.
        assert!(matches!(
            decide(
                Some(&base),
                LocalState::Deleted { deleted_at: 5 },
                RemoteState::File(base.clone())
            ),
            Decision::DeleteRemote { .. }
        ));
        // Exclusão remota contra local inalterado -> delete local.
        assert!(matches!(
            decide(
                Some(&base),
                LocalState::File(base.clone()),
                RemoteState::Deleted
            ),
            Decision::DeleteLocal { .. }
        ));
    }

    #[test]
    fn reconcilia_exclusao_por_hash_sem_comparar_mtime_com_deleted_at() {
        let base = entry("a", 1);
        // Hash local difere da base: edição não sincronizada é preservada e reenviada,
        // mesmo com mtime anterior ao tombstone remoto.
        match decide(
            Some(&base),
            LocalState::File(entry("b", 2)),
            RemoteState::Deleted,
        ) {
            Decision::Upload { base_hash, .. } => assert_eq!(base_hash, ABSENT_HASH),
            other => panic!("esperava upload, veio {other:?}"),
        }
        // Hash local igual à base: exclusão remota apaga o arquivo local.
        assert!(matches!(
            decide(
                Some(&base),
                LocalState::File(base.clone()),
                RemoteState::Deleted
            ),
            Decision::DeleteLocal { .. }
        ));
        // Base existe, mas o arquivo local sumiu: limpa a base.
        assert!(matches!(
            decide(
                Some(&base),
                LocalState::Deleted { deleted_at: 10 },
                RemoteState::Deleted
            ),
            Decision::Skip { base: None }
        ));
        // Sem base e com arquivo local: preserva e envia.
        match decide(
            None,
            LocalState::File(entry("b", 2)),
            RemoteState::Deleted,
        ) {
            Decision::Upload { base_hash, .. } => assert_eq!(base_hash, ABSENT_HASH),
            other => panic!("esperava upload, veio {other:?}"),
        }
        // Remoto editou depois do tombstone local -> download.
        assert!(matches!(
            decide(
                Some(&base),
                LocalState::Deleted { deleted_at: 10 },
                RemoteState::File(entry("b", 20))
            ),
            Decision::Download { .. }
        ));
        // Tombstone local vence um remoto mais antigo e usa o hash remoto atual.
        match decide(
            Some(&base),
            LocalState::Deleted { deleted_at: 20 },
            RemoteState::File(entry("b", 10)),
        ) {
            Decision::DeleteRemote { base_hash, .. } => {
                assert_eq!(base_hash, entry("b", 10).hash)
            }
            other => panic!("esperava delete remoto, veio {other:?}"),
        }
    }

    #[test]
    fn conflito_empata_para_local_e_remoto_maior_vence() {
        let local = entry("a", 100);
        let remote = entry("b", 100);
        assert!(matches!(
            decide(
                None,
                LocalState::File(local.clone()),
                RemoteState::File(remote.clone())
            ),
            Decision::Conflict {
                local_wins: true,
                ..
            }
        ));
        assert!(matches!(
            decide(
                None,
                LocalState::File(entry("a", 99)),
                RemoteState::File(entry("b", 100))
            ),
            Decision::Conflict {
                local_wins: false,
                ..
            }
        ));
    }
}
