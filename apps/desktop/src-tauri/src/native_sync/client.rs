use std::path::Path;
use std::time::Duration;

use reqwest::header::CONTENT_LENGTH;
use reqwest::{redirect, Client, Response, StatusCode};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::io::AsyncWriteExt;
use tokio_util::io::ReaderStream;

use super::error::{SyncError, SyncResult};
use super::manifest::{hex_encode, validate_remote_manifest};
use super::types::{normalize_sha256, FileEntry, RemoteManifest};

const BASE_HASH_HEADER: &str = "X-Nebula-Base-Hash";
const MTIME_HEADER: &str = "X-Nebula-Mtime";
const HASH_HEADER: &str = "X-Nebula-Hash";

#[derive(Debug)]
pub struct SyncClient {
    http: Client,
    server_url: reqwest::Url,
    token: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DownloadedBody {
    pub hash: String,
    pub mtime: Option<u64>,
    pub size: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct DeleteBody<'a> {
    path: &'a str,
    deleted_at: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    base_hash: Option<&'a str>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ErrorBody {
    #[serde(default)]
    error: Option<String>,
    #[serde(default)]
    current_hash: Option<String>,
    #[serde(default)]
    current_mtime: Option<u64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PutResult {
    #[serde(default)]
    ok: bool,
    hash: String,
    mtime: u64,
    size: u64,
}

fn safe_code(code: Option<String>) -> Option<String> {
    code.filter(|value| {
        !value.is_empty()
            && value.len() <= 64
            && value
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
    })
}

impl SyncClient {
    pub fn new(server_url: &str, token: &str) -> SyncResult<Self> {
        let token = token.trim();
        if token.is_empty() {
            return Err(SyncError::InvalidConfig(
                "Informe o token de sync do servidor.".to_owned(),
            ));
        }
        let mut url = reqwest::Url::parse(server_url.trim()).map_err(|_| {
            SyncError::InvalidConfig("A URL do servidor de sync é inválida.".to_owned())
        })?;
        if !matches!(url.scheme(), "http" | "https")
            || url.host_str().is_none()
            || !url.username().is_empty()
            || url.password().is_some()
            || url.query().is_some()
            || url.fragment().is_some()
        {
            return Err(SyncError::InvalidConfig(
                "Use uma URL HTTP(S) do servidor de sync, sem credenciais, query ou fragmento."
                    .to_owned(),
            ));
        }
        let base_path = url.path().trim_end_matches('/').to_owned();
        url.set_path(&base_path);
        let http = Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .redirect(redirect::Policy::none())
            .no_proxy()
            .build()
            .map_err(|_| {
                SyncError::InvalidConfig(
                    "Não foi possível preparar o cliente HTTP do sync.".to_owned(),
                )
            })?;
        Ok(Self {
            http,
            server_url: url,
            token: token.to_owned(),
        })
    }

    fn endpoint(&self, suffix: &str) -> SyncResult<reqwest::Url> {
        let mut url = self.server_url.clone();
        let base_path = self.server_url.path().trim_end_matches('/');
        url.set_path(&format!("{base_path}/api/sync/{suffix}"));
        Ok(url)
    }

    fn request(
        &self,
        method: reqwest::Method,
        suffix: &str,
    ) -> SyncResult<reqwest::RequestBuilder> {
        Ok(self
            .http
            .request(method, self.endpoint(suffix)?)
            .bearer_auth(&self.token))
    }

    async fn ensure_success(response: Response) -> SyncResult<Response> {
        if response.status().is_success() {
            return Ok(response);
        }
        let status = response.status();
        let body = response.bytes().await.unwrap_or_default();
        let parsed: Option<ErrorBody> = serde_json::from_slice(&body).ok();
        match status {
            StatusCode::UNAUTHORIZED => Err(SyncError::Unauthorized),
            StatusCode::SERVICE_UNAVAILABLE => Err(SyncError::Unavailable),
            StatusCode::CONFLICT => Err(SyncError::Conflict {
                current_hash: parsed
                    .as_ref()
                    .and_then(|body| body.current_hash.as_deref())
                    .and_then(normalize_sha256),
                current_mtime: parsed.as_ref().and_then(|body| body.current_mtime),
            }),
            StatusCode::NOT_FOUND => Err(SyncError::NotFound),
            _ => Err(SyncError::Http {
                status: status.as_u16(),
                code: safe_code(parsed.and_then(|body| body.error)),
            }),
        }
    }

    pub async fn fetch_manifest(&self) -> SyncResult<RemoteManifest> {
        let response = self
            .request(reqwest::Method::GET, "manifest")?
            .send()
            .await
            .map_err(|_| SyncError::Network)?;
        let response = Self::ensure_success(response).await?;
        let manifest: RemoteManifest = response.json().await.map_err(|_| {
            SyncError::Protocol("O servidor de sync retornou um manifesto inválido.".to_owned())
        })?;
        validate_remote_manifest(manifest)
    }

    /// Baixa o corpo em streaming diretamente para um temporário já reservado
    /// pelo chamador. Em caso de erro, o arquivo é removido.
    pub async fn download_to(
        &self,
        relative: &str,
        destination: &Path,
    ) -> SyncResult<DownloadedBody> {
        let response = self
            .request(reqwest::Method::GET, "file")?
            .query(&[("path", relative)])
            .send()
            .await
            .map_err(|_| SyncError::Network)?;
        let mut response = Self::ensure_success(response).await?;

        let declared_hash = match response.headers().get(HASH_HEADER) {
            Some(value) => {
                let text = value.to_str().map_err(|_| {
                    SyncError::Protocol("O servidor enviou um hash de arquivo inválido.".to_owned())
                })?;
                Some(normalize_sha256(text).ok_or_else(|| {
                    SyncError::Protocol("O servidor enviou um hash de arquivo inválido.".to_owned())
                })?)
            }
            None => None,
        };
        let declared_mtime = match response.headers().get(MTIME_HEADER) {
            Some(value) => Some(
                value
                    .to_str()
                    .ok()
                    .and_then(|text| text.trim().parse::<u64>().ok())
                    .ok_or_else(|| {
                        SyncError::Protocol(
                            "O servidor enviou um mtime de arquivo inválido.".to_owned(),
                        )
                    })?,
            ),
            None => None,
        };

        let mut file = tokio::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(destination)
            .await
            .map_err(|_| {
                SyncError::Io("Não foi possível criar o temporário do download.".to_owned())
            })?;
        let mut hasher = Sha256::new();
        let mut total = 0u64;
        loop {
            match response.chunk().await {
                Ok(Some(chunk)) => {
                    if file.write_all(&chunk).await.is_err() {
                        let _ = tokio::fs::remove_file(destination).await;
                        return Err(SyncError::Io(
                            "Não foi possível gravar o download no workspace.".to_owned(),
                        ));
                    }
                    hasher.update(&chunk);
                    total += chunk.len() as u64;
                }
                Ok(None) => break,
                Err(_) => {
                    drop(file);
                    let _ = tokio::fs::remove_file(destination).await;
                    return Err(SyncError::Network);
                }
            }
        }
        if file.sync_all().await.is_err() {
            drop(file);
            let _ = tokio::fs::remove_file(destination).await;
            return Err(SyncError::Io(
                "Não foi possível finalizar o arquivo baixado.".to_owned(),
            ));
        }
        drop(file);

        let hash = hex_encode(&hasher.finalize());
        if declared_hash
            .as_deref()
            .is_some_and(|declared| declared != hash)
        {
            let _ = tokio::fs::remove_file(destination).await;
            return Err(SyncError::RemoteChanged);
        }
        Ok(DownloadedBody {
            hash,
            mtime: declared_mtime,
            size: total,
        })
    }

    /// Envia o arquivo local em streaming, sem carregá-lo em memória.
    pub async fn upload_file(
        &self,
        relative: &str,
        absolute: &Path,
        base_hash: Option<&str>,
        expected_hash: &str,
        mtime: u64,
    ) -> SyncResult<FileEntry> {
        let file = tokio::fs::File::open(absolute).await.map_err(|_| {
            SyncError::Io("Não foi possível abrir o arquivo local para envio.".to_owned())
        })?;
        let metadata = file.metadata().await.map_err(|_| {
            SyncError::Io("Não foi possível ler os metadados do arquivo local.".to_owned())
        })?;
        if !metadata.is_file() {
            return Err(SyncError::InvalidPath(
                "O caminho não aponta para um arquivo regular.".to_owned(),
            ));
        }
        let body = reqwest::Body::wrap_stream(ReaderStream::new(file));
        let mut request = self
            .request(reqwest::Method::PUT, "file")?
            .query(&[("path", relative)])
            .header(CONTENT_LENGTH, metadata.len())
            .header(MTIME_HEADER, mtime)
            .body(body);
        if let Some(base_hash) = base_hash {
            request = request.header(BASE_HASH_HEADER, base_hash);
        }
        let response = request.send().await.map_err(|_| SyncError::Network)?;
        let response = Self::ensure_success(response).await?;
        let result: PutResult = response.json().await.map_err(|_| {
            SyncError::Protocol(
                "O servidor de sync retornou uma resposta de upload inválida.".to_owned(),
            )
        })?;
        if !result.ok {
            return Err(SyncError::Protocol(
                "O servidor de sync não confirmou o upload.".to_owned(),
            ));
        }
        let response_hash = normalize_sha256(&result.hash).ok_or_else(|| {
            SyncError::Protocol("O servidor de sync retornou um hash inválido.".to_owned())
        })?;
        if response_hash != expected_hash.to_ascii_lowercase() {
            return Err(SyncError::LocalChanged);
        }
        Ok(FileEntry {
            hash: response_hash,
            mtime: result.mtime,
            size: result.size,
        })
    }

    pub async fn delete_file(
        &self,
        relative: &str,
        deleted_at: u64,
        base_hash: Option<&str>,
    ) -> SyncResult<()> {
        let body = DeleteBody {
            path: relative,
            deleted_at,
            base_hash,
        };
        let response = self
            .request(reqwest::Method::POST, "delete")?
            .json(&body)
            .send()
            .await
            .map_err(|_| SyncError::Network)?;
        let _ = Self::ensure_success(response).await?;
        Ok(())
    }
}
