use std::fmt;

/// Erros do motor de sync. As mensagens públicas nunca incluem token, headers
/// de autenticação ou o corpo bruto de respostas HTTP.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SyncError {
    InvalidPath(String),
    InvalidConfig(String),
    InvalidState(String),
    Unauthorized,
    Unavailable,
    Conflict {
        current_hash: Option<String>,
        current_mtime: Option<u64>,
    },
    ConflictUnresolved,
    NotFound,
    RemoteChanged,
    LocalChanged,
    Http {
        status: u16,
        code: Option<String>,
    },
    Network,
    Protocol(String),
    Io(String),
}

impl SyncError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::InvalidPath(_) => "invalid_path",
            Self::InvalidConfig(_) => "invalid_config",
            Self::InvalidState(_) => "invalid_state",
            Self::Unauthorized => "unauthorized",
            Self::Unavailable => "unavailable",
            Self::Conflict { .. } => "conflict",
            Self::ConflictUnresolved => "conflict_unresolved",
            Self::NotFound => "not_found",
            Self::RemoteChanged => "remote_changed",
            Self::LocalChanged => "local_changed",
            Self::Http { .. } => "http_error",
            Self::Network => "network_error",
            Self::Protocol(_) => "protocol_error",
            Self::Io(_) => "io_error",
        }
    }

    pub fn public_message(&self) -> String {
        match self {
            Self::InvalidPath(message)
            | Self::InvalidConfig(message)
            | Self::InvalidState(message)
            | Self::Protocol(message)
            | Self::Io(message) => message.clone(),
            Self::Unauthorized => "Token de sync ausente ou inválido.".to_owned(),
            Self::Unavailable => {
                "O sync nativo está desabilitado ou indisponível no servidor.".to_owned()
            }
            Self::Conflict { .. } => "O arquivo remoto mudou durante a sincronização.".to_owned(),
            Self::ConflictUnresolved => {
                "O arquivo continuou mudando no servidor e o conflito não pôde ser resolvido."
                    .to_owned()
            }
            Self::NotFound => "O arquivo não foi encontrado no servidor.".to_owned(),
            Self::RemoteChanged => "O conteúdo remoto mudou durante o download.".to_owned(),
            Self::LocalChanged => "O arquivo local mudou durante a sincronização.".to_owned(),
            Self::Http { status, code } => match code {
                Some(code)
                    if code.len() <= 64
                        && code
                            .bytes()
                            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') =>
                {
                    format!("O servidor de sync respondeu com erro {status} ({code}).")
                }
                _ => format!("O servidor de sync respondeu com erro {status}."),
            },
            Self::Network => "Não foi possível comunicar com o servidor de sync.".to_owned(),
        }
    }
}

impl fmt::Display for SyncError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.public_message())
    }
}

impl std::error::Error for SyncError {}

pub type SyncResult<T> = Result<T, SyncError>;
