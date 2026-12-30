export const SUPPORTED_FILE_EXTENSIONS = ['.md', '.json'] as const;
export const SUPPORTED_ATTACHMENT_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'] as const;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_TEXT_FILE_BYTES = 5 * 1024 * 1024;
/** Diretório de metadados do servidor; nunca é exposto pela API de arquivos. */
export const SERVER_METADATA_DIRECTORY = '.nebula';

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
  'forbidden',
  'unauthorized',
  'payload_too_large',
  'rate_limited',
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

export type ServerMode = 'desktop' | 'web';

export interface HealthResponse {
  status: 'ok';
  mode: ServerMode;
  /** Nome exibível do workspace; nunca um caminho absoluto do host. */
  workspaceLabel: string;
}

export const SYNC_MANIFEST_SCHEMA_VERSION = 1;

export interface SyncManifestFile {
  /** Caminho relativo à raiz do workspace, sempre em formato POSIX. */
  path: string;
  sha256: string;
  size: number;
  /** Data de modificação do arquivo em ISO 8601. */
  mtime: string;
}

export interface SyncTombstone {
  path: string;
  deletedAt: string;
  revision: number;
}

export interface SyncManifestResponse {
  schemaVersion: typeof SYNC_MANIFEST_SCHEMA_VERSION;
  revision: number;
  /** true quando o cursor `since` é antigo demais e a resposta é um snapshot completo. */
  resetRequired: boolean;
  files: SyncManifestFile[];
  tombstones: SyncTombstone[];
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
