export const SUPPORTED_FILE_EXTENSIONS = ['.md', '.json'] as const;
export const SUPPORTED_ATTACHMENT_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'] as const;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

const ATTACHMENT_CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
};

export function attachmentContentType(fileName: string): string | null {
  const lower = fileName.toLowerCase();
  for (const extension of SUPPORTED_ATTACHMENT_EXTENSIONS) {
    if (lower.endsWith(extension)) {
      return ATTACHMENT_CONTENT_TYPES[extension] ?? null;
    }
  }
  return null;
}

export function isSupportedAttachmentExtension(fileName: string): boolean {
  return attachmentContentType(fileName) !== null;
}

export const STORAGE_ERROR_CODES = [
  'invalid_path',
  'unsupported_file',
  'invalid_request',
  'not_found',
  'conflict',
  'internal',
  'unavailable',
  'invalid_json'
] as const;

export type StorageErrorCode = (typeof STORAGE_ERROR_CODES)[number];

export type StorageEntryKind = 'file' | 'directory';

export interface StorageEntry {
  /** Caminho relativo à raiz do workspace, sempre em formato POSIX. */
  path: string;
  name: string;
  kind: StorageEntryKind;
  /** Tamanho em bytes para arquivos; null para diretórios. */
  size: number | null;
  /** Data de modificação em ISO 8601. */
  modifiedAt: string;
}

export interface ApiErrorBody {
  error: {
    code: StorageErrorCode;
    message: string;
  };
}

export interface HealthResponse {
  status: 'ok';
  workspace: string;
}

export interface ListFilesResponse {
  entries: StorageEntry[];
}

export interface ReadFileResponse {
  content: string;
}

export interface WriteFileRequest {
  content: string;
}

export interface RenameFileRequest {
  /** Novo nome do arquivo, na mesma pasta do caminho atual. */
  name: string;
}

export function isStorageErrorCode(value: unknown): value is StorageErrorCode {
  return typeof value === 'string' && (STORAGE_ERROR_CODES as readonly string[]).includes(value);
}

export function isSupportedExtension(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return SUPPORTED_FILE_EXTENSIONS.some((extension) => lower.endsWith(extension));
}
