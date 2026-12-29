import type { ProjectFileKind } from './artifacts';

export const FILE_NAME_MAX_LENGTH = 200;
const FILE_NAME_MAX_BYTES = 255;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const INVALID_FILE_NAME_CHARACTERS = /[\\/:*?"<>|]/;
const WINDOWS_RESERVED_NAME_PATTERN = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;

/** Rejeita nomes de dispositivo reservados do Windows, inclusive com extensão. */
export function isWindowsReservedName(name: string): boolean {
  const stem = (name.split('.', 1)[0] ?? '').trimEnd();
  return WINDOWS_RESERVED_NAME_PATTERN.test(stem);
}

/** Valida um segmento de caminho portátil para Windows e Linux/macOS. */
export function isValidPathSegmentName(segment: string): boolean {
  return (
    segment.length > 0 &&
    segment !== '.' &&
    segment !== '..' &&
    !segment.endsWith('.') &&
    !segment.endsWith(' ') &&
    !CONTROL_CHARACTERS.test(segment) &&
    !INVALID_FILE_NAME_CHARACTERS.test(segment) &&
    !isWindowsReservedName(segment)
  );
}

export interface RenameFileNameParts {
  baseName: string;
  /** Extensão original, preservando a grafia (`.md`, `.kanban.json`, `.board.json`). */
  suffix: string;
}

const SUFFIX_BY_KIND: Record<ProjectFileKind, string> = {
  note: '.md',
  kanban: '.kanban.json',
  board: '.board.json'
};

/** Extensão canônica associada a cada tipo de artefato. */
export function fileSuffixForKind(kind: ProjectFileKind): string {
  return SUFFIX_BY_KIND[kind];
}

/** Separa o nome-base da extensão conhecida do tipo do artefacto, sem alterar a grafia. */
export function splitFileNameForRename(
  fileName: string,
  kind: ProjectFileKind
): RenameFileNameParts | null {
  const suffix = SUFFIX_BY_KIND[kind];
  const lower = fileName.toLowerCase();
  if (!lower.endsWith(suffix)) {
    return null;
  }
  return {
    baseName: fileName.slice(0, -suffix.length),
    suffix: fileName.slice(-suffix.length)
  };
}

/** Apara o nome-base e rejeita nomes vazios, relativos ou com caracteres inválidos. */
export function normalizeFileBaseName(value: string): string | null {
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.endsWith('.') ||
    CONTROL_CHARACTERS.test(trimmed) ||
    INVALID_FILE_NAME_CHARACTERS.test(trimmed) ||
    isWindowsReservedName(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const character of value) {
    const codePoint = character.codePointAt(0) ?? 0;
    bytes += codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;
  }
  return bytes;
}

/** Valida um único segmento de nome de arquivo, já incluindo a extensão. */
export function isValidFileName(name: string): boolean {
  if (
    name.length === 0 ||
    name !== name.trim() ||
    name === '.' ||
    name === '..' ||
    name.endsWith('.') ||
    name.length > FILE_NAME_MAX_LENGTH ||
    CONTROL_CHARACTERS.test(name) ||
    INVALID_FILE_NAME_CHARACTERS.test(name) ||
    isWindowsReservedName(name)
  ) {
    return false;
  }
  return utf8ByteLength(name) <= FILE_NAME_MAX_BYTES;
}

/** Monta o nome final preservando a extensão original; devolve null se o resultado for inválido. */
export function composeFileNameForRename(
  parts: RenameFileNameParts,
  baseName: string
): string | null {
  const normalizedBase = normalizeFileBaseName(baseName);
  if (normalizedBase === null) {
    return null;
  }
  const fileName = `${normalizedBase}${parts.suffix}`;
  return isValidFileName(fileName) ? fileName : null;
}

/** Monta o nome canônico de um novo arquivo do tipo informado. */
export function composeFileNameForKind(kind: ProjectFileKind, baseName: string): string | null {
  return composeFileNameForRename({ baseName: '', suffix: SUFFIX_BY_KIND[kind] }, baseName);
}

export interface RenamedFileContent {
  content: string;
  changed: boolean;
}

/**
 * Prepara o conteúdo para acompanhar um rename: sincroniza o `title` interno de
 * kanbans e boards, preservando os demais campos. Notas e JSON inválidos ficam intactos.
 */
export function updateContentForFileRename(
  content: string,
  kind: ProjectFileKind,
  baseName: string
): RenamedFileContent {
  if (kind === 'note') {
    return { content, changed: false };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return { content, changed: false };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { content, changed: false };
  }

  const record = parsed as Record<string, unknown>;
  if (record.title === baseName) {
    return { content, changed: false };
  }

  return {
    content: `${JSON.stringify({ ...record, title: baseName }, null, 2)}\n`,
    changed: true
  };
}
