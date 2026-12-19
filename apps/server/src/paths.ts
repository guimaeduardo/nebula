import path from 'node:path';
import { isSupportedExtension } from '@nebula/shared';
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
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new WorkspaceError('invalid_path', 'O caminho contém segmentos inválidos.');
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
