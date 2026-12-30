use std::collections::{BTreeMap, HashMap};
use std::fs::OpenOptions;
use std::sync::{Arc, Mutex};
use std::time::{Duration, UNIX_EPOCH};

use serde::Deserialize;
use sha2::{Digest, Sha256};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

use super::client::SyncClient;
use super::engine;
use super::error::SyncError;
use super::manifest::{hex_encode, mtime_millis};
use super::types::SyncSummary;

const TOKEN: &str = "sync-secret";
const DEVICE: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

#[derive(Clone)]
struct ServerFile {
    bytes: Vec<u8>,
    hash: String,
    mtime: u64,
}

#[derive(Clone)]
struct ConflictHook {
    path: String,
    replacement: ServerFile,
    mtime: u64,
}

struct DownloadHook {
    path: String,
    workspace: std::path::PathBuf,
    bytes: Vec<u8>,
    mtime: u64,
}

struct TestState {
    enabled: bool,
    token: String,
    files: BTreeMap<String, ServerFile>,
    tombstones: BTreeMap<String, u64>,
    put_conflict: Option<ConflictHook>,
    delete_conflict: Option<ConflictHook>,
    download_hook: Option<DownloadHook>,
}

impl TestState {
    fn new(token: &str) -> Self {
        Self {
            enabled: true,
            token: token.to_owned(),
            files: BTreeMap::new(),
            tombstones: BTreeMap::new(),
            put_conflict: None,
            delete_conflict: None,
            download_hook: None,
        }
    }

    fn set_file(&mut self, path: &str, bytes: &[u8], mtime: u64) {
        self.tombstones.remove(path);
        self.files.insert(
            path.to_owned(),
            ServerFile {
                bytes: bytes.to_vec(),
                hash: hash_bytes(bytes),
                mtime,
            },
        );
    }
}

struct TestServer {
    url: String,
    state: Arc<Mutex<TestState>>,
}

impl TestServer {
    async fn start() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let state = Arc::new(Mutex::new(TestState::new(TOKEN)));
        let server_state = Arc::clone(&state);
        tokio::spawn(async move {
            while let Ok((stream, _)) = listener.accept().await {
                let state = Arc::clone(&server_state);
                tokio::spawn(async move {
                    handle_connection(stream, state).await;
                });
            }
        });
        Self {
            url: format!("http://{address}"),
            state,
        }
    }
}

fn hash_bytes(bytes: &[u8]) -> String {
    hex_encode(&Sha256::digest(bytes))
}

fn set_mtime(path: &std::path::Path, mtime: u64) {
    let file = OpenOptions::new().write(true).open(path).unwrap();
    file.set_modified(UNIX_EPOCH + Duration::from_millis(mtime))
        .unwrap();
}

fn file_mtime(path: &std::path::Path) -> u64 {
    mtime_millis(std::fs::metadata(path).unwrap().modified().unwrap())
}

fn write_local(workspace: &std::path::Path, relative: &str, bytes: &[u8], mtime: u64) {
    let path = workspace.join(relative);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).unwrap();
    }
    std::fs::write(&path, bytes).unwrap();
    set_mtime(&path, mtime);
}

fn read_local(workspace: &std::path::Path, relative: &str) -> Vec<u8> {
    std::fs::read(workspace.join(relative)).unwrap()
}

async fn run_sync(workspace: &std::path::Path, server: &TestServer, now: u64) -> SyncSummary {
    let client = SyncClient::new(&server.url, TOKEN).unwrap();
    engine::run(workspace, DEVICE, &client, now).await.unwrap()
}

#[derive(Deserialize)]
struct DeletePayload {
    path: String,
    #[serde(rename = "deletedAt")]
    deleted_at: u64,
    #[serde(rename = "baseHash")]
    base_hash: Option<String>,
}

struct Response {
    status: u16,
    headers: Vec<(String, String)>,
    body: Vec<u8>,
}

impl Response {
    fn json(status: u16, value: serde_json::Value) -> Self {
        Self {
            status,
            headers: vec![("Content-Type".to_owned(), "application/json".to_owned())],
            body: serde_json::to_vec(&value).unwrap(),
        }
    }

    fn empty(status: u16) -> Self {
        Self {
            status,
            headers: Vec::new(),
            body: Vec::new(),
        }
    }
}

struct Request {
    method: String,
    target: String,
    headers: HashMap<String, String>,
    body: Vec<u8>,
}

fn find_header_end(bytes: &[u8]) -> Option<usize> {
    bytes.windows(4).position(|window| window == b"\r\n\r\n")
}

async fn read_request(stream: &mut TcpStream) -> Option<Request> {
    let mut data = Vec::new();
    let mut buffer = [0u8; 8192];
    let header_end = loop {
        if let Some(position) = find_header_end(&data) {
            break position;
        }
        let read = stream.read(&mut buffer).await.ok()?;
        if read == 0 {
            return None;
        }
        data.extend_from_slice(&buffer[..read]);
    };
    let head = String::from_utf8_lossy(&data[..header_end]);
    let mut lines = head.split("\r\n");
    let mut request_line = lines.next()?.split_whitespace();
    let method = request_line.next()?.to_owned();
    let target = request_line.next()?.to_owned();
    let mut headers = HashMap::new();
    for line in lines {
        if let Some((name, value)) = line.split_once(':') {
            headers.insert(name.trim().to_ascii_lowercase(), value.trim().to_owned());
        }
    }
    let content_length = headers
        .get("content-length")
        .and_then(|value| value.parse::<usize>().ok())
        .unwrap_or(0);
    let mut body = data[(header_end + 4)..].to_vec();
    while body.len() < content_length {
        let read = stream.read(&mut buffer).await.ok()?;
        if read == 0 {
            break;
        }
        body.extend_from_slice(&buffer[..read]);
    }
    body.truncate(content_length);
    Some(Request {
        method,
        target,
        headers,
        body,
    })
}

async fn write_response(stream: &mut TcpStream, response: Response) {
    let reason = match response.status {
        200 => "OK",
        400 => "Bad Request",
        401 => "Unauthorized",
        404 => "Not Found",
        409 => "Conflict",
        503 => "Service Unavailable",
        _ => "Error",
    };
    let mut head = format!(
        "HTTP/1.1 {} {}\r\nContent-Length: {}\r\nConnection: close\r\n",
        response.status,
        reason,
        response.body.len()
    );
    for (name, value) in &response.headers {
        head.push_str(&format!("{name}: {value}\r\n"));
    }
    head.push_str("\r\n");
    let _ = stream.write_all(head.as_bytes()).await;
    let _ = stream.write_all(&response.body).await;
    let _ = stream.shutdown().await;
}

fn authorize(request: &Request, state: &TestState) -> Option<Response> {
    if !state.enabled {
        return Some(Response::json(
            503,
            serde_json::json!({"error": "sync_disabled", "message": "desabilitado"}),
        ));
    }
    let bearer = request
        .headers
        .get("authorization")
        .and_then(|value| value.strip_prefix("Bearer "));
    let explicit = request.headers.get("x-nebula-token").map(String::as_str);
    if bearer != Some(state.token.as_str()) && explicit != Some(state.token.as_str()) {
        return Some(Response::json(
            401,
            serde_json::json!({"error": "unauthorized", "message": "token"}),
        ));
    }
    None
}

fn percent_decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut output = Vec::new();
    let mut index = 0;
    while index < bytes.len() {
        match bytes[index] {
            b'%' if index + 2 < bytes.len() => {
                let text = std::str::from_utf8(&bytes[index + 1..index + 3]).unwrap_or("00");
                output.push(u8::from_str_radix(text, 16).unwrap_or(b' '));
                index += 3;
            }
            b'+' => {
                output.push(b' ');
                index += 1;
            }
            byte => {
                output.push(byte);
                index += 1;
            }
        }
    }
    String::from_utf8_lossy(&output).into_owned()
}

fn query_path(target: &str) -> Option<String> {
    let query = target.split_once('?')?.1;
    query.split('&').find_map(|pair| {
        let (key, value) = pair.split_once('=')?;
        (key == "path").then(|| percent_decode(value))
    })
}

fn conflict_response(file: &ServerFile) -> Response {
    Response::json(
        409,
        serde_json::json!({
            "error": "conflict",
            "currentHash": file.hash,
            "currentMtime": file.mtime
        }),
    )
}

async fn process_request(request: Request, state: &Arc<Mutex<TestState>>) -> Response {
    {
        let state = state.lock().unwrap();
        if let Some(response) = authorize(&request, &state) {
            return response;
        }
    }
    let (path_part, _) = request
        .target
        .split_once('?')
        .unwrap_or((&request.target, ""));
    match (request.method.as_str(), path_part) {
        ("GET", "/api/sync/manifest") => {
            let state = state.lock().unwrap();
            let files: serde_json::Map<String, serde_json::Value> = state
                .files
                .iter()
                .map(|(path, file)| {
                    (
                        path.clone(),
                        serde_json::json!({"hash": file.hash, "mtime": file.mtime, "size": file.bytes.len()}),
                    )
                })
                .collect();
            let tombstones: serde_json::Map<String, serde_json::Value> = state
                .tombstones
                .iter()
                .map(|(path, deleted_at)| {
                    (path.clone(), serde_json::json!({"deletedAt": deleted_at}))
                })
                .collect();
            Response::json(
                200,
                serde_json::json!({
                    "version": 1,
                    "generatedAt": "2026-01-01T00:00:00.000Z",
                    "files": files,
                    "tombstones": tombstones
                }),
            )
        }
        ("GET", "/api/sync/file") => {
            let path = match query_path(&request.target) {
                Some(path) => path,
                None => {
                    return Response::json(400, serde_json::json!({"error": "invalid_request"}))
                }
            };
            let hook = {
                let mut state = state.lock().unwrap();
                if state
                    .download_hook
                    .as_ref()
                    .is_some_and(|hook| hook.path == path)
                {
                    state.download_hook.take()
                } else {
                    None
                }
            };
            if let Some(hook) = hook {
                write_local(&hook.workspace, &hook.path, &hook.bytes, hook.mtime);
            }
            let state = state.lock().unwrap();
            match state.files.get(&path) {
                Some(file) => {
                    let mut response = Response::empty(200);
                    response.headers.push((
                        "Content-Type".to_owned(),
                        "application/octet-stream".to_owned(),
                    ));
                    response
                        .headers
                        .push(("X-Nebula-Hash".to_owned(), file.hash.clone()));
                    response
                        .headers
                        .push(("X-Nebula-Mtime".to_owned(), file.mtime.to_string()));
                    response.body = file.bytes.clone();
                    response
                }
                None => Response::json(404, serde_json::json!({"error": "not_found"})),
            }
        }
        ("PUT", "/api/sync/file") => {
            let path = match query_path(&request.target) {
                Some(path) => path,
                None => {
                    return Response::json(400, serde_json::json!({"error": "invalid_request"}))
                }
            };
            let body_hash = hash_bytes(&request.body);
            let mtime = request
                .headers
                .get("x-nebula-mtime")
                .and_then(|value| value.parse::<u64>().ok())
                .unwrap_or(0);
            let base_hash = request.headers.get("x-nebula-base-hash").cloned();
            let mut state = state.lock().unwrap();
            if let Some(hook) = state.put_conflict.take() {
                if hook.path == path {
                    state.set_file(&hook.path, &hook.replacement.bytes, hook.mtime);
                    return conflict_response(&state.files[&path]);
                }
                state.put_conflict = Some(hook);
            }
            if let Some(base_hash) = base_hash {
                if let Some(current) = state.files.get(&path) {
                    if current.hash != base_hash.to_ascii_lowercase() {
                        return conflict_response(current);
                    }
                }
            } else if let Some(current) = state.files.get(&path) {
                // Sem baseHash o servidor aceita a escrita, como no contrato real.
                let _ = current;
            }
            state.tombstones.remove(&path);
            state.files.insert(
                path.clone(),
                ServerFile {
                    bytes: request.body.clone(),
                    hash: body_hash.clone(),
                    mtime,
                },
            );
            Response::json(
                200,
                serde_json::json!({
                    "ok": true,
                    "path": path,
                    "hash": body_hash,
                    "mtime": mtime,
                    "size": request.body.len()
                }),
            )
        }
        ("POST", "/api/sync/delete") => {
            let payload: DeletePayload = match serde_json::from_slice(&request.body) {
                Ok(payload) => payload,
                Err(_) => {
                    return Response::json(400, serde_json::json!({"error": "invalid_request"}))
                }
            };
            let mut state = state.lock().unwrap();
            if let Some(hook) = state.delete_conflict.take() {
                if hook.path == payload.path {
                    state.set_file(&hook.path, &hook.replacement.bytes, hook.mtime);
                    return conflict_response(&state.files[&payload.path]);
                }
                state.delete_conflict = Some(hook);
            }
            if let Some(base_hash) = payload.base_hash {
                if let Some(current) = state.files.get(&payload.path) {
                    if current.hash != base_hash.to_ascii_lowercase() {
                        return conflict_response(current);
                    }
                }
            }
            state.files.remove(&payload.path);
            state
                .tombstones
                .insert(payload.path.clone(), payload.deleted_at);
            Response::json(
                200,
                serde_json::json!({"ok": true, "path": payload.path, "deletedAt": payload.deleted_at}),
            )
        }
        _ => Response::json(404, serde_json::json!({"error": "not_found"})),
    }
}

async fn handle_connection(mut stream: TcpStream, state: Arc<Mutex<TestState>>) {
    let Some(request) = read_request(&mut stream).await else {
        return;
    };
    let response = process_request(request, &state).await;
    write_response(&mut stream, response).await;
}

#[tokio::test]
async fn fluxo_de_tres_vias_cria_edita_e_exclui_com_tombstones() {
    let workspace = tempfile::tempdir().unwrap();
    let server = TestServer::start().await;

    // Criação local -> upload.
    write_local(
        workspace.path(),
        "notas/alpha.md",
        b"alpha v1",
        1_700_000_000_100,
    );
    let first = run_sync(workspace.path(), &server, 1_000).await;
    assert_eq!(first.uploaded, 1);
    assert!(first.errors.is_empty());
    assert_eq!(
        server.state.lock().unwrap().files["notas/alpha.md"].mtime,
        1_700_000_000_100
    );

    // Criação remota -> download.
    server
        .state
        .lock()
        .unwrap()
        .set_file("notas/beta.md", b"beta remoto", 1_700_000_000_200);
    let second = run_sync(workspace.path(), &server, 2_000).await;
    assert_eq!(second.downloaded, 1);
    assert_eq!(
        read_local(workspace.path(), "notas/beta.md"),
        b"beta remoto"
    );
    assert_eq!(
        file_mtime(&workspace.path().join("notas/beta.md")),
        1_700_000_000_200
    );

    // Edição remota -> download.
    server
        .state
        .lock()
        .unwrap()
        .set_file("notas/beta.md", b"beta remoto v2", 1_700_000_000_300);
    let third = run_sync(workspace.path(), &server, 3_000).await;
    assert_eq!(third.downloaded, 1);
    assert_eq!(
        read_local(workspace.path(), "notas/beta.md"),
        b"beta remoto v2"
    );

    // Edição local -> upload.
    write_local(
        workspace.path(),
        "notas/alpha.md",
        b"alpha v2",
        1_700_000_000_400,
    );
    let fourth = run_sync(workspace.path(), &server, 4_000).await;
    assert_eq!(fourth.uploaded, 1);
    assert_eq!(
        server.state.lock().unwrap().files["notas/alpha.md"].bytes,
        b"alpha v2"
    );

    // Exclusão local -> tombstone remoto.
    std::fs::remove_file(workspace.path().join("notas/alpha.md")).unwrap();
    let fifth = run_sync(workspace.path(), &server, 5_000).await;
    assert_eq!(fifth.deleted_remote, 1);
    {
        let state = server.state.lock().unwrap();
        assert!(!state.files.contains_key("notas/alpha.md"));
        assert_eq!(state.tombstones["notas/alpha.md"], 5_000);
    }

    // Tombstone remoto contra local inalterado -> exclusão local.
    {
        let mut state = server.state.lock().unwrap();
        state.files.remove("notas/beta.md");
        state.tombstones.insert("notas/beta.md".to_owned(), 6_000);
    }
    let sixth = run_sync(workspace.path(), &server, 6_000).await;
    assert_eq!(sixth.deleted_local, 1);
    assert!(!workspace.path().join("notas/beta.md").exists());
    assert!(sixth.errors.is_empty());
}

#[tokio::test]
async fn conflito_local_vence_preserva_remoto_com_mtime_e_sincroniza_copia() {
    let workspace = tempfile::tempdir().unwrap();
    let server = TestServer::start().await;
    write_local(workspace.path(), "nota.md", b"base", 1_700_000_000_100);
    run_sync(workspace.path(), &server, 1_000).await;

    let mtime = 1_700_000_000_200;
    write_local(workspace.path(), "nota.md", b"versao local", mtime);
    server
        .state
        .lock()
        .unwrap()
        .set_file("nota.md", b"versao remota", mtime);
    let now = 1_700_000_000_500;
    let summary = run_sync(workspace.path(), &server, now).await;

    let conflict_path = "nota.conflict-20231114-221320.md";
    assert_eq!(summary.conflicts.len(), 1);
    assert_eq!(summary.conflicts[0].original_path, "nota.md");
    assert_eq!(summary.conflicts[0].conflict_path, conflict_path);
    assert_eq!(summary.uploaded, 2);
    assert_eq!(summary.downloaded, 1);
    assert!(summary.errors.is_empty());
    assert_eq!(read_local(workspace.path(), "nota.md"), b"versao local");
    assert_eq!(
        read_local(workspace.path(), conflict_path),
        b"versao remota"
    );
    assert_eq!(file_mtime(&workspace.path().join(conflict_path)), mtime);
    let state = server.state.lock().unwrap();
    assert_eq!(state.files["nota.md"].bytes, b"versao local");
    assert_eq!(state.files[conflict_path].bytes, b"versao remota");
    assert_eq!(state.files[conflict_path].mtime, mtime);
}

#[tokio::test]
async fn conflito_remoto_vence_preserva_local_com_mtime_e_sincroniza_copia() {
    let workspace = tempfile::tempdir().unwrap();
    let server = TestServer::start().await;
    write_local(
        workspace.path(),
        "pasta/nota.md",
        b"base",
        1_700_000_000_100,
    );
    run_sync(workspace.path(), &server, 1_000).await;

    let local_mtime = 1_700_000_000_200;
    let remote_mtime = 1_700_000_000_201;
    write_local(
        workspace.path(),
        "pasta/nota.md",
        b"versao local perdedora",
        local_mtime,
    );
    server.state.lock().unwrap().set_file(
        "pasta/nota.md",
        b"versao remota vencedora",
        remote_mtime,
    );
    let summary = run_sync(workspace.path(), &server, 1_700_000_000_500).await;

    let conflict_path = "pasta/nota.conflict-20231114-221320.md";
    assert_eq!(summary.conflicts.len(), 1);
    assert_eq!(summary.conflicts[0].conflict_path, conflict_path);
    assert_eq!(summary.uploaded, 1);
    assert_eq!(summary.downloaded, 1);
    assert!(summary.errors.is_empty());
    assert_eq!(
        read_local(workspace.path(), "pasta/nota.md"),
        b"versao remota vencedora"
    );
    assert_eq!(
        file_mtime(&workspace.path().join("pasta/nota.md")),
        remote_mtime
    );
    assert_eq!(
        read_local(workspace.path(), conflict_path),
        b"versao local perdedora"
    );
    assert_eq!(
        file_mtime(&workspace.path().join(conflict_path)),
        local_mtime
    );
    let state = server.state.lock().unwrap();
    assert_eq!(
        state.files["pasta/nota.md"].bytes,
        b"versao remota vencedora"
    );
    assert_eq!(state.files[conflict_path].bytes, b"versao local perdedora");
}

#[tokio::test]
async fn streaming_binario_preserva_sha256_e_mtime_nos_dois_sentidos() {
    let workspace = tempfile::tempdir().unwrap();
    let server = TestServer::start().await;
    let binary: Vec<u8> = (0..300_000u32)
        .map(|index| ((index * 31 + index / 97) % 256) as u8)
        .collect();
    let expected_hash = hash_bytes(&binary);
    let download_mtime = 1_700_000_000_123;

    server
        .state
        .lock()
        .unwrap()
        .set_file("anexos/grande.bin", &binary, download_mtime);
    let downloaded = run_sync(workspace.path(), &server, 1_000).await;
    assert_eq!(downloaded.downloaded, 1);
    assert_eq!(
        hash_bytes(&read_local(workspace.path(), "anexos/grande.bin")),
        expected_hash
    );
    assert_eq!(
        file_mtime(&workspace.path().join("anexos/grande.bin")),
        download_mtime
    );

    let upload_mtime = 1_700_000_000_987;
    let outgoing: Vec<u8> = binary.iter().rev().copied().collect();
    let outgoing_hash = hash_bytes(&outgoing);
    write_local(
        workspace.path(),
        "anexos/upload.bin",
        &outgoing,
        upload_mtime,
    );
    let uploaded = run_sync(workspace.path(), &server, 2_000).await;
    assert_eq!(uploaded.uploaded, 1);
    let state = server.state.lock().unwrap();
    let stored = &state.files["anexos/upload.bin"];
    assert_eq!(stored.hash, outgoing_hash);
    assert_eq!(stored.bytes, outgoing);
    assert_eq!(stored.mtime, upload_mtime);
}

#[tokio::test]
async fn edicao_vence_tombstone_remoto_e_remove_tombstone() {
    let workspace = tempfile::tempdir().unwrap();
    let server = TestServer::start().await;
    write_local(workspace.path(), "nota.md", b"base", 1_700_000_000_100);
    run_sync(workspace.path(), &server, 1_000).await;

    {
        let mut state = server.state.lock().unwrap();
        state.files.remove("nota.md");
        state
            .tombstones
            .insert("nota.md".to_owned(), 1_700_000_000_200);
    }
    write_local(
        workspace.path(),
        "nota.md",
        b"editado depois",
        1_700_000_000_300,
    );
    let summary = run_sync(workspace.path(), &server, 2_000).await;
    assert_eq!(summary.uploaded, 1);
    assert!(summary.errors.is_empty());
    let state = server.state.lock().unwrap();
    assert_eq!(state.files["nota.md"].bytes, b"editado depois");
    assert!(!state.tombstones.contains_key("nota.md"));
}

#[tokio::test]
async fn tombstone_local_mais_novo_vence_edicao_remota() {
    let workspace = tempfile::tempdir().unwrap();
    let server = TestServer::start().await;
    write_local(workspace.path(), "nota.md", b"base", 1_700_000_000_100);
    run_sync(workspace.path(), &server, 1_000).await;

    // Simula uma exclusão local já detectada antes (tombstone persistido).
    let state_path = workspace
        .path()
        .join(".nebula")
        .join(format!("sync-state-{DEVICE}.json"));
    let mut stored: serde_json::Value =
        serde_json::from_slice(&std::fs::read(&state_path).unwrap()).unwrap();
    stored["localTombstones"] = serde_json::json!({
        "nota.md": {"deletedAt": 1_700_000_000_400u64, "baseHash": hash_bytes(b"base")}
    });
    std::fs::write(&state_path, serde_json::to_vec_pretty(&stored).unwrap()).unwrap();
    std::fs::remove_file(workspace.path().join("nota.md")).unwrap();
    server
        .state
        .lock()
        .unwrap()
        .set_file("nota.md", b"remoto mais antigo", 1_700_000_000_300);

    let summary = run_sync(workspace.path(), &server, 1_700_000_000_500).await;
    assert_eq!(summary.deleted_remote, 1);
    assert!(summary.errors.is_empty());
    let state = server.state.lock().unwrap();
    assert!(!state.files.contains_key("nota.md"));
    assert_eq!(state.tombstones["nota.md"], 1_700_000_000_400);
}

#[tokio::test]
async fn conflito_409_no_put_reconsulta_e_resolve_por_lww() {
    let workspace = tempfile::tempdir().unwrap();
    let server = TestServer::start().await;
    write_local(workspace.path(), "nota.md", b"base", 1_700_000_000_100);
    run_sync(workspace.path(), &server, 1_000).await;

    write_local(
        workspace.path(),
        "nota.md",
        b"local vencedora",
        1_700_000_000_300,
    );
    server.state.lock().unwrap().put_conflict = Some(ConflictHook {
        path: "nota.md".to_owned(),
        replacement: ServerFile {
            bytes: b"remota concorrente".to_vec(),
            hash: hash_bytes(b"remota concorrente"),
            mtime: 1_700_000_000_200,
        },
        mtime: 1_700_000_000_200,
    });
    let summary = run_sync(workspace.path(), &server, 1_700_000_000_500).await;
    assert!(summary.errors.is_empty(), "{:?}", summary.errors);
    assert_eq!(summary.conflicts.len(), 1);
    let conflict_path = &summary.conflicts[0].conflict_path;
    assert_eq!(read_local(workspace.path(), "nota.md"), b"local vencedora");
    assert_eq!(
        read_local(workspace.path(), conflict_path),
        b"remota concorrente"
    );
    assert_eq!(
        server.state.lock().unwrap().files["nota.md"].bytes,
        b"local vencedora"
    );
}

#[tokio::test]
async fn conflito_409_no_delete_reconsulta_e_reaplica_exclusao() {
    let workspace = tempfile::tempdir().unwrap();
    let server = TestServer::start().await;
    write_local(workspace.path(), "nota.md", b"base", 1_700_000_000_100);
    run_sync(workspace.path(), &server, 1_000).await;

    std::fs::remove_file(workspace.path().join("nota.md")).unwrap();
    server.state.lock().unwrap().delete_conflict = Some(ConflictHook {
        path: "nota.md".to_owned(),
        replacement: ServerFile {
            bytes: b"edicao remota antiga".to_vec(),
            hash: hash_bytes(b"edicao remota antiga"),
            mtime: 1_700_000_000_150,
        },
        mtime: 1_700_000_000_150,
    });
    // O tombstone local detectado em `now` é mais novo que a edição remota.
    let summary = run_sync(workspace.path(), &server, 1_700_000_000_500).await;
    assert!(summary.errors.is_empty(), "{:?}", summary.errors);
    assert_eq!(summary.deleted_remote, 1);
    let state = server.state.lock().unwrap();
    assert!(!state.files.contains_key("nota.md"));
    assert!(state.tombstones.contains_key("nota.md"));
}

#[tokio::test]
async fn erros_401_503_sao_tipados_e_nao_alteram_workspace() {
    let workspace = tempfile::tempdir().unwrap();
    write_local(workspace.path(), "nota.md", b"local", 1_700_000_000_100);
    let server = TestServer::start().await;

    let wrong_token = SyncClient::new(&server.url, "token-errado").unwrap();
    assert_eq!(
        wrong_token.fetch_manifest().await.unwrap_err(),
        SyncError::Unauthorized
    );
    let unauthorized = engine::run(workspace.path(), DEVICE, &wrong_token, 1_000)
        .await
        .unwrap_err();
    assert_eq!(unauthorized, SyncError::Unauthorized);

    server.state.lock().unwrap().enabled = false;
    let client = SyncClient::new(&server.url, TOKEN).unwrap();
    assert_eq!(
        client.fetch_manifest().await.unwrap_err(),
        SyncError::Unavailable
    );
    let unavailable = engine::preview(workspace.path(), DEVICE, &client, 1_000)
        .await
        .unwrap_err();
    assert_eq!(unavailable, SyncError::Unavailable);
    assert_eq!(read_local(workspace.path(), "nota.md"), b"local");
    assert!(!workspace.path().join(".nebula").exists());
}

#[tokio::test]
async fn edicao_local_durante_download_vira_conflito_sem_ser_sobrescrita() {
    let workspace = tempfile::tempdir().unwrap();
    let server = TestServer::start().await;
    write_local(workspace.path(), "nota.md", b"base", 1_700_000_000_100);
    run_sync(workspace.path(), &server, 1_000).await;

    // O remoto mudou e o local ainda está na base no momento da varredura.
    server
        .state
        .lock()
        .unwrap()
        .set_file("nota.md", b"remoto", 1_700_000_000_200);
    server.state.lock().unwrap().download_hook = Some(DownloadHook {
        path: "nota.md".to_owned(),
        workspace: workspace.path().to_path_buf(),
        bytes: b"edicao local concorrente".to_vec(),
        mtime: 1_700_000_000_300,
    });

    let summary = run_sync(workspace.path(), &server, 1_700_000_000_500).await;
    assert!(summary.errors.is_empty(), "{:?}", summary.errors);
    assert_eq!(summary.conflicts.len(), 1);
    let conflict_path = &summary.conflicts[0].conflict_path;
    assert_eq!(
        read_local(workspace.path(), "nota.md"),
        b"edicao local concorrente"
    );
    assert_eq!(read_local(workspace.path(), conflict_path), b"remoto");
    let state = server.state.lock().unwrap();
    assert_eq!(state.files["nota.md"].bytes, b"edicao local concorrente");
    assert_eq!(state.files[conflict_path].bytes, b"remoto");
}

#[tokio::test]
async fn exclusao_web_de_nota_sincronizada_inalterada_apaga_local_e_limpa_base() {
    let workspace = tempfile::tempdir().unwrap();
    let server = TestServer::start().await;
    write_local(workspace.path(), "nota.md", b"base", 1_700_000_000_100);
    run_sync(workspace.path(), &server, 1_000).await;

    {
        let mut state = server.state.lock().unwrap();
        state.files.remove("nota.md");
        state
            .tombstones
            .insert("nota.md".to_owned(), 1_700_000_000_200);
    }
    let summary = run_sync(workspace.path(), &server, 2_000).await;
    assert_eq!(summary.deleted_local, 1);
    assert_eq!(summary.uploaded, 0);
    assert!(summary.errors.is_empty(), "{:?}", summary.errors);
    assert!(!workspace.path().join("nota.md").exists());

    let state_path = workspace
        .path()
        .join(".nebula")
        .join(format!("sync-state-{DEVICE}.json"));
    let stored: serde_json::Value =
        serde_json::from_slice(&std::fs::read(&state_path).unwrap()).unwrap();
    assert!(stored["base"].get("nota.md").is_none());
}

#[tokio::test]
async fn exclusao_web_com_edicao_local_nao_sincronizada_preserva_e_reenvia() {
    let workspace = tempfile::tempdir().unwrap();
    let server = TestServer::start().await;
    write_local(workspace.path(), "nota.md", b"base", 1_700_000_000_100);
    run_sync(workspace.path(), &server, 1_000).await;

    // Edição local com mtime anterior ao deletedAt do tombstone remoto.
    write_local(
        workspace.path(),
        "nota.md",
        b"edicao local ainda nao sincronizada",
        1_700_000_000_150,
    );
    {
        let mut state = server.state.lock().unwrap();
        state.files.remove("nota.md");
        state
            .tombstones
            .insert("nota.md".to_owned(), 1_700_000_000_900);
    }
    let summary = run_sync(workspace.path(), &server, 2_000).await;
    assert_eq!(summary.uploaded, 1);
    assert_eq!(summary.deleted_local, 0);
    assert!(summary.errors.is_empty(), "{:?}", summary.errors);
    assert_eq!(
        read_local(workspace.path(), "nota.md"),
        b"edicao local ainda nao sincronizada"
    );
    let state = server.state.lock().unwrap();
    assert_eq!(
        state.files["nota.md"].bytes,
        b"edicao local ainda nao sincronizada"
    );
    assert!(!state.tombstones.contains_key("nota.md"));
}

#[tokio::test]
async fn exclusao_web_com_nota_apenas_local_preserva_e_envia() {
    let workspace = tempfile::tempdir().unwrap();
    let server = TestServer::start().await;
    write_local(
        workspace.path(),
        "notas/local.md",
        b"nota local",
        1_700_000_000_100,
    );
    {
        let mut state = server.state.lock().unwrap();
        state
            .tombstones
            .insert("notas/local.md".to_owned(), 1_700_000_000_900);
    }
    let summary = run_sync(workspace.path(), &server, 2_000).await;
    assert_eq!(summary.uploaded, 1);
    assert_eq!(summary.deleted_local, 0);
    assert!(summary.errors.is_empty(), "{:?}", summary.errors);
    assert_eq!(read_local(workspace.path(), "notas/local.md"), b"nota local");
    let state = server.state.lock().unwrap();
    assert_eq!(state.files["notas/local.md"].bytes, b"nota local");
    assert!(!state.tombstones.contains_key("notas/local.md"));
}

#[tokio::test]
async fn exclusao_nativa_seguida_de_recriacao_web_baixa_a_nova_versao() {
    let workspace = tempfile::tempdir().unwrap();
    let server = TestServer::start().await;
    write_local(workspace.path(), "nota.md", b"base", 1_700_000_000_100);
    run_sync(workspace.path(), &server, 1_000).await;

    std::fs::remove_file(workspace.path().join("nota.md")).unwrap();
    let deleted = run_sync(workspace.path(), &server, 1_500).await;
    assert_eq!(deleted.deleted_remote, 1);
    assert!(deleted.errors.is_empty(), "{:?}", deleted.errors);

    // A recriação web substitui o tombstone por um arquivo no manifesto.
    server
        .state
        .lock()
        .unwrap()
        .set_file("nota.md", b"recriada na web", 1_700_000_000_800);
    let recreated = run_sync(workspace.path(), &server, 2_000).await;
    assert_eq!(recreated.downloaded, 1);
    assert_eq!(recreated.deleted_local, 0);
    assert!(recreated.errors.is_empty(), "{:?}", recreated.errors);
    assert_eq!(read_local(workspace.path(), "nota.md"), b"recriada na web");
}

#[tokio::test]
async fn remoto_ausente_sem_tombstone_e_skip_e_preserva_base() {
    let workspace = tempfile::tempdir().unwrap();
    let server = TestServer::start().await;
    write_local(workspace.path(), "nota.md", b"base", 1_700_000_000_100);
    run_sync(workspace.path(), &server, 1_000).await;

    server.state.lock().unwrap().files.remove("nota.md");
    let summary = run_sync(workspace.path(), &server, 2_000).await;
    assert_eq!(summary.deleted_local, 0);
    assert_eq!(summary.uploaded, 0);
    assert_eq!(summary.downloaded, 0);
    assert!(summary.errors.is_empty(), "{:?}", summary.errors);
    assert_eq!(read_local(workspace.path(), "nota.md"), b"base");

    let state_path = workspace
        .path()
        .join(".nebula")
        .join(format!("sync-state-{DEVICE}.json"));
    let stored: serde_json::Value =
        serde_json::from_slice(&std::fs::read(&state_path).unwrap()).unwrap();
    assert_eq!(stored["base"]["nota.md"]["hash"], hash_bytes(b"base"));

    let again = run_sync(workspace.path(), &server, 3_000).await;
    assert_eq!(again.deleted_local, 0);
    assert_eq!(again.uploaded, 0);
    assert_eq!(read_local(workspace.path(), "nota.md"), b"base");
}

#[tokio::test]
async fn tombstone_antigo_com_nota_local_nova_no_mesmo_caminho_e_enviado() {
    let workspace = tempfile::tempdir().unwrap();
    let server = TestServer::start().await;
    write_local(workspace.path(), "nota.md", b"antiga", 1_700_000_000_100);
    run_sync(workspace.path(), &server, 1_000).await;

    std::fs::remove_file(workspace.path().join("nota.md")).unwrap();
    let deleted = run_sync(workspace.path(), &server, 1_700_000_000_500).await;
    assert_eq!(deleted.deleted_remote, 1);
    assert!(deleted.errors.is_empty(), "{:?}", deleted.errors);

    // Nota nova criada localmente no mesmo caminho, com mtime anterior ao tombstone.
    write_local(
        workspace.path(),
        "nota.md",
        b"nota nova local",
        1_700_000_000_100,
    );
    let summary = run_sync(workspace.path(), &server, 1_700_000_001_000).await;
    assert_eq!(summary.uploaded, 1);
    assert_eq!(summary.deleted_local, 0);
    assert!(summary.errors.is_empty(), "{:?}", summary.errors);
    assert_eq!(read_local(workspace.path(), "nota.md"), b"nota nova local");
    let state = server.state.lock().unwrap();
    assert_eq!(state.files["nota.md"].bytes, b"nota nova local");
    assert!(!state.tombstones.contains_key("nota.md"));
}
