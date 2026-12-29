export type NativeSyncErrorStatus = 400 | 401 | 404 | 409 | 413 | 500 | 503;

export type NativeSyncErrorCode =
  | 'sync_disabled'
  | 'unauthorized'
  | 'invalid_path'
  | 'invalid_request'
  | 'not_found'
  | 'conflict'
  | 'payload_too_large'
  | 'internal';

interface ConflictDetails {
  currentHash: string;
  currentMtime: number;
}

export class NativeSyncError extends Error {
  readonly status: NativeSyncErrorStatus;
  readonly code: NativeSyncErrorCode;
  readonly details: ConflictDetails | null;

  constructor(
    status: NativeSyncErrorStatus,
    code: NativeSyncErrorCode,
    message: string,
    options?: { cause?: unknown; details?: ConflictDetails }
  ) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'NativeSyncError';
    this.status = status;
    this.code = code;
    this.details = options?.details ?? null;
  }
}

export function invalidPath(message = 'Caminho inválido para o workspace.'): NativeSyncError {
  return new NativeSyncError(400, 'invalid_path', message);
}

export function invalidRequest(message: string): NativeSyncError {
  return new NativeSyncError(400, 'invalid_request', message);
}

export function notFound(path: string): NativeSyncError {
  return new NativeSyncError(404, 'not_found', `Arquivo não encontrado: "${path}".`);
}

export function conflict(currentHash: string, currentMtime: number): NativeSyncError {
  return new NativeSyncError(409, 'conflict', 'O arquivo foi alterado no servidor.', {
    details: { currentHash, currentMtime }
  });
}

export function internalError(message: string, cause?: unknown): NativeSyncError {
  return new NativeSyncError(500, 'internal', message, { cause });
}
