import path from 'node:path';
import {
  SERVER_METADATA_DIRECTORY,
  attachmentContentType,
  isSupportedExtension,
  isValidPathSegmentName
} from '@nebula/shared';
import { WorkspaceError } from './errors';

const WINDOWS_DRIVE_PREFIX = /^[a-zA-Z]:/;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const MAX_RELATIVE_PATH_LENGTH = 1024;

export interface NormalizePathOptions {
  allowRoot?: boolean;
}

/**
 * Valida e normaliza um caminho relativo ao workspace.
 * A raiz é representada por string vazia e só é aceita quando `allowRoot` é true.
 */
export function normalizeRelativePath(
  input: string,
  options: NormalizePathOptions = {}
): string {
  if (input === '') {
    if (options.allowRoot) {
      return '';
    }
    throw new WorkspaceError('invalid_path', 'Informe o caminho relativo de um arquivo.');
  }

  if (
    input.length > MAX_RELATIVE_PATH_LENGTH ||
    CONTROL_CHARACTERS.test(input) ||
    input.includes('\\') ||
    input.startsWith('/') ||
    WINDOWS_DRIVE_PREFIX.test(input)
  ) {
    throw new WorkspaceError(
      'invalid_path',
      'O caminho deve ser relativo ao workspace e usar barras "/".'
    );
  }

  const segments = input.split('/');
  if (segments.some((segment) => !isValidPathSegmentName(segment))) {
    throw new WorkspaceError('invalid_path', 'O caminho contém segmentos inválidos.');
  }
  if (segments.includes(SERVER_METADATA_DIRECTORY)) {
    throw new WorkspaceError(
      'invalid_path',
      `O diretório "${SERVER_METADATA_DIRECTORY}" é reservado para metadados do servidor.`
    );
  }

  return segments.join('/');
}

export function assertSupportedFile(relativePath: string): void {
  if (!isSupportedExtension(path.posix.basename(relativePath))) {
    throw new WorkspaceError(
      'unsupported_file',
      'Somente arquivos .md e .json podem ser acessados por esta API.'
    );
  }
}

export interface AttachmentPathInfo {
  normalized: string;
  contentType: string;
}

/** Valida um anexo de imagem restrito a `projetos/<slug>/anexos/`. */
export function normalizeAttachmentPath(input: string): AttachmentPathInfo {
  const normalized = normalizeRelativePath(input);
  const segments = normalized.split('/');
  if (
    segments.length < 4 ||
    segments[0] !== 'projetos' ||
    segments[1] === '' ||
    segments[2] !== 'anexos' ||
    segments[3] === ''
  ) {
    throw new WorkspaceError(
      'invalid_path',
      'Anexos devem ficar em "projetos/<slug>/anexos/".'
    );
  }
  const contentType = attachmentContentType(path.posix.basename(normalized));
  if (contentType === null) {
    throw new WorkspaceError(
      'unsupported_file',
      'Somente imagens PNG, JPEG, WEBP e GIF são aceitas como anexos.'
    );
  }
  return { normalized, contentType };
}

/** Indica se o arquivo pode ser lido por algum endpoint de conteúdo do workspace. */
export function isSyncableWorkspacePath(input: string): boolean {
  let normalized: string;
  try {
    normalized = normalizeRelativePath(input);
  } catch {
    return false;
  }

  if (isSupportedExtension(path.posix.basename(normalized))) {
    return true;
  }

  try {
    normalizeAttachmentPath(normalized);
    return true;
  } catch {
    return false;
  }
}
