import { isValidPathSegmentName } from '@nebula/shared';
import { invalidPath } from './errors';

const MAX_RELATIVE_PATH_LENGTH = 1024;
const WINDOWS_DRIVE_PREFIX = /^[a-zA-Z]:/;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const IGNORED_DIRECTORIES = new Set(['.nebula', '.git', 'node_modules']);
const IGNORED_FILE_SUFFIXES = ['.tmp', '.swp', '.bak'];

export function isIgnoredDirectory(name: string): boolean {
  return IGNORED_DIRECTORIES.has(name);
}

export function isIgnoredFileName(name: string): boolean {
  const lowerName = name.toLowerCase();
  return IGNORED_FILE_SUFFIXES.some((suffix) => lowerName.endsWith(suffix));
}

/**
 * Valida um caminho relativo ao workspace usando exclusivamente barras "/".
 * Diretórios internos e arquivos temporários conhecidos nunca entram no sync.
 */
export function normalizeSyncPath(input: unknown): string {
  if (typeof input !== 'string' || input.length === 0) {
    throw invalidPath('Informe o caminho relativo do arquivo.');
  }
  if (
    input.length > MAX_RELATIVE_PATH_LENGTH ||
    CONTROL_CHARACTERS.test(input) ||
    input.includes('\\') ||
    input.startsWith('/') ||
    WINDOWS_DRIVE_PREFIX.test(input)
  ) {
    throw invalidPath('O caminho deve ser relativo ao workspace e usar barras "/".');
  }

  const segments = input.split('/');
  if (segments.some((segment) => !isValidPathSegmentName(segment))) {
    throw invalidPath('O caminho contém segmentos inválidos.');
  }
  if (segments.slice(0, -1).some((segment) => isIgnoredDirectory(segment))) {
    throw invalidPath('O caminho aponta para um diretório ignorado pelo sync.');
  }

  const fileName = segments[segments.length - 1] ?? '';
  if (isIgnoredDirectory(fileName) || isIgnoredFileName(fileName)) {
    throw invalidPath('O caminho aponta para um arquivo ignorado pelo sync.');
  }

  return segments.join('/');
}
