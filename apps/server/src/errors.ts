import type { StorageErrorCode } from '@nebula/shared';

export type ServerErrorCode = Exclude<StorageErrorCode, 'invalid_json'>;

export type ServerErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 503;

const STATUS_BY_CODE: Record<ServerErrorCode, ServerErrorStatus> = {
  invalid_path: 400,
  unsupported_file: 400,
  invalid_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  payload_too_large: 413,
  rate_limited: 429,
  unavailable: 503,
  internal: 500
};

export class WorkspaceError extends Error {
  readonly code: ServerErrorCode;
  readonly status: ServerErrorStatus;

  constructor(code: ServerErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'WorkspaceError';
    this.code = code;
    this.status = STATUS_BY_CODE[code];
  }
}

export function isErrnoException(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error;
}

export function mapFsError(error: unknown, relativePath: string): WorkspaceError {
  if (error instanceof WorkspaceError) {
    return error;
  }

  if (isErrnoException(error)) {
    switch (error.code) {
      case 'ENOENT':
        return new WorkspaceError(
          'not_found',
          `Caminho não encontrado: "${relativePath || '.'}".`,
          { cause: error }
        );
      case 'EISDIR':
      case 'ENOTDIR':
      case 'ENAMETOOLONG':
      case 'EEXIST':
      case 'ELOOP':
      case 'EINVAL':
        return new WorkspaceError(
          'invalid_path',
          'O caminho informado não é válido para esta operação.',
          { cause: error }
        );
      default:
        break;
    }
  }

  return new WorkspaceError('internal', 'Não foi possível acessar o workspace.', { cause: error });
}
