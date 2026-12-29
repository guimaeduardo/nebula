use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use super::error::{SyncError, SyncResult};

pub const MAX_RELATIVE_PATH_LENGTH: usize = 1024;
const IGNORED_DIRECTORIES: [&str; 3] = [".nebula", ".git", "node_modules"];
const IGNORED_FILE_SUFFIXES: [&str; 3] = [".tmp", ".swp", ".bak"];

pub fn is_ignored_directory(name: &str) -> bool {
    IGNORED_DIRECTORIES.contains(&name)
}

pub fn is_ignored_file_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    IGNORED_FILE_SUFFIXES
        .iter()
        .any(|suffix| lower.ends_with(suffix))
}

fn is_drive_prefix(path: &str) -> bool {
    let bytes = path.as_bytes();
    bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':'
}

fn is_windows_reserved_name(name: &str) -> bool {
    let stem = name
        .split('.')
        .next()
        .unwrap_or_default()
        .trim_end_matches(' ');
    let upper = stem.to_ascii_uppercase();
    matches!(upper.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (upper.len() == 4
            && (upper.starts_with("COM") || upper.starts_with("LPT"))
            && matches!(upper.as_bytes()[3], b'1'..=b'9'))
}

fn is_valid_path_segment(segment: &str) -> bool {
    !segment.is_empty()
        && segment != "."
        && segment != ".."
        && !segment.ends_with('.')
        && !segment.ends_with(' ')
        && !segment
            .chars()
            .any(|c| c <= '\u{1f}' || c == '\u{7f}' || matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*' | '/' | '\\'))
        && !is_windows_reserved_name(segment)
}

/// Valida e devolve um caminho relativo ao workspace, sempre com barras `/`.
pub fn validate_relative_path(input: &str) -> SyncResult<String> {
    if input.is_empty() {
        return Err(SyncError::InvalidPath(
            "Informe o caminho relativo do arquivo.".to_owned(),
        ));
    }
    if input.len() > MAX_RELATIVE_PATH_LENGTH
        || input.chars().any(|c| c <= '\u{1f}' || c == '\u{7f}')
        || input.contains('\\')
        || input.starts_with('/')
        || is_drive_prefix(input)
    {
        return Err(SyncError::InvalidPath(
            "O caminho deve ser relativo ao workspace e usar barras \"/\".".to_owned(),
        ));
    }

    let segments: Vec<&str> = input.split('/').collect();
    if segments.iter().any(|segment| !is_valid_path_segment(segment)) {
        return Err(SyncError::InvalidPath(
            "O caminho contém segmentos inválidos.".to_owned(),
        ));
    }
    if segments
        .iter()
        .take(segments.len().saturating_sub(1))
        .any(|segment| is_ignored_directory(segment))
    {
        return Err(SyncError::InvalidPath(
            "O caminho aponta para um diretório ignorado pelo sync.".to_owned(),
        ));
    }

    let file_name = segments.last().copied().unwrap_or_default();
    if is_ignored_directory(file_name) || is_ignored_file_name(file_name) {
        return Err(SyncError::InvalidPath(
            "O caminho aponta para um arquivo ignorado pelo sync.".to_owned(),
        ));
    }

    Ok(segments.join("/"))
}

fn io_error(action: &str) -> SyncError {
    SyncError::Io(format!("Não foi possível {action} no workspace."))
}

#[derive(Debug, Clone)]
pub struct WorkspacePaths {
    root: PathBuf,
}

impl WorkspacePaths {
    pub fn new(root: &Path) -> SyncResult<Self> {
        let canonical = fs::canonicalize(root).map_err(|_| {
            SyncError::InvalidConfig(
                "O workspace informado não existe ou não é acessível.".to_owned(),
            )
        })?;
        let metadata = fs::metadata(&canonical).map_err(|_| {
            SyncError::InvalidConfig(
                "O workspace informado não existe ou não é acessível.".to_owned(),
            )
        })?;
        if !metadata.is_dir() {
            return Err(SyncError::InvalidConfig(
                "O caminho do workspace não é um diretório.".to_owned(),
            ));
        }
        Ok(Self { root: canonical })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// Resolve um arquivo que já precisa existir, sem atravessar symlinks.
    pub fn resolve_existing_file(&self, relative: &str) -> SyncResult<PathBuf> {
        let relative = validate_relative_path(relative)?;
        let mut current = self.root.clone();
        let segments: Vec<&str> = relative.split('/').collect();
        for (index, segment) in segments.iter().enumerate() {
            current.push(segment);
            let metadata = fs::symlink_metadata(&current).map_err(|_| SyncError::NotFound)?;
            if metadata.file_type().is_symlink() {
                return Err(SyncError::InvalidPath(
                    "O caminho atravessa um symlink, que não é sincronizado.".to_owned(),
                ));
            }
            if index + 1 == segments.len() {
                if !metadata.is_file() {
                    return Err(SyncError::InvalidPath(
                        "O caminho não aponta para um arquivo regular.".to_owned(),
                    ));
                }
            } else if !metadata.is_dir() {
                return Err(SyncError::InvalidPath(
                    "O caminho contém um componente que não é diretório.".to_owned(),
                ));
            }
        }
        self.ensure_confined(&current)?;
        Ok(current)
    }

    /// Resolve um destino de escrita, criando diretórios ausentes sem aceitar
    /// symlinks em nenhum componente já existente.
    pub fn resolve_for_write(&self, relative: &str) -> SyncResult<PathBuf> {
        let relative = validate_relative_path(relative)?;
        let mut current = self.root.clone();
        let segments: Vec<&str> = relative.split('/').collect();
        for (index, segment) in segments.iter().enumerate() {
            current.push(segment);
            let is_last = index + 1 == segments.len();
            match fs::symlink_metadata(&current) {
                Ok(metadata) => {
                    if metadata.file_type().is_symlink() {
                        return Err(SyncError::InvalidPath(
                            "O caminho atravessa um symlink, que não é sincronizado.".to_owned(),
                        ));
                    }
                    if is_last {
                        if metadata.is_dir() {
                            return Err(SyncError::InvalidPath(
                                "O caminho não aponta para um arquivo regular.".to_owned(),
                            ));
                        }
                    } else if !metadata.is_dir() {
                        return Err(SyncError::InvalidPath(
                            "O caminho contém um componente que não é diretório.".to_owned(),
                        ));
                    }
                }
                Err(error) if error.kind() == ErrorKind::NotFound => {
                    if is_last {
                        // O arquivo final ainda não existe; o diretório pai precisa ser seguro.
                    } else {
                        match fs::create_dir(&current) {
                            Ok(()) => {}
                            Err(error) if error.kind() == ErrorKind::AlreadyExists => {
                                let metadata = fs::symlink_metadata(&current)
                                    .map_err(|_| io_error("validar o diretório"))?;
                                if metadata.file_type().is_symlink() || !metadata.is_dir() {
                                    return Err(SyncError::InvalidPath(
                                        "O caminho contém um diretório inválido.".to_owned(),
                                    ));
                                }
                            }
                            Err(_) => return Err(io_error("criar o diretório")),
                        }
                    }
                }
                Err(_) => return Err(io_error("inspecionar o caminho")),
            }
        }
        self.ensure_confined(&current)?;
        Ok(current)
    }

    fn ensure_confined(&self, path: &Path) -> SyncResult<()> {
        let existing_parent = path.parent().unwrap_or(&self.root);
        let canonical_parent =
            fs::canonicalize(existing_parent).map_err(|_| io_error("validar o caminho"))?;
        if !canonical_parent.starts_with(&self.root) {
            return Err(SyncError::InvalidPath(
                "O caminho escapa do workspace.".to_owned(),
            ));
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(unix)]
    use std::os::unix::fs::symlink;

    #[test]
    fn valida_caminhos_relativos() {
        assert_eq!(
            validate_relative_path("notas/ideia.md").unwrap(),
            "notas/ideia.md"
        );
        for invalid in [
            "",
            "/absoluto.md",
            "C:/windows.md",
            "c:relativo.md",
            "a\\b.md",
            "a//b.md",
            "a/./b.md",
            "a/../b.md",
            "notas/arquivo:invalido.md",
            "notas/arquivo.md.",
            "notas/arquivo.md ",
            "notas/CON.md",
            "CON/arquivo.md",
            "notas/aux.txt",
            "notas/COM1.md",
            "notas/lpt9",
            "controle\u{0}.md",
            "controle\n.md",
            ".nebula/sync-state-x.json",
            "dir/.git/config",
            "node_modules/pkg/a.js",
            "arquivo.tmp",
            "arquivo.SWP",
            "backup.bak",
        ] {
            assert!(
                validate_relative_path(invalid).is_err(),
                "deveria rejeitar {invalid:?}"
            );
        }
    }

    #[test]
    fn confina_escrita_e_rejeita_symlink() {
        let workspace = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        let paths = WorkspacePaths::new(workspace.path()).unwrap();

        let created = paths.resolve_for_write("notas/sub/ideia.md").unwrap();
        assert!(created.ends_with("notas/sub/ideia.md"));
        assert!(created.starts_with(workspace.path().canonicalize().unwrap()));

        fs::write(outside.path().join("segredo.md"), "fora").unwrap();
        #[cfg(unix)]
        {
            symlink(outside.path(), workspace.path().join("link")).unwrap();
            assert!(paths.resolve_for_write("link/segredo.md").is_err());
            assert!(paths.resolve_existing_file("link/segredo.md").is_err());
        }
        assert!(paths.resolve_for_write("../fora.md").is_err());
    }

    #[test]
    fn resolve_existing_rejeita_diretorio_e_inexistente() {
        let workspace = tempfile::tempdir().unwrap();
        fs::create_dir(workspace.path().join("dir")).unwrap();
        fs::write(workspace.path().join("ok.md"), "ok").unwrap();
        let paths = WorkspacePaths::new(workspace.path()).unwrap();
        assert!(paths.resolve_existing_file("ok.md").is_ok());
        assert!(paths.resolve_existing_file("dir").is_err());
        assert_eq!(
            paths.resolve_existing_file("sumiu.md"),
            Err(SyncError::NotFound)
        );
    }
}
