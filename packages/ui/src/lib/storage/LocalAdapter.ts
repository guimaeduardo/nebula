import {
  backupFileName,
  isStorageErrorCode,
  type ApiErrorBody,
  type AuthSessionResponse,
  type AuthStatusResponse,
  type BackupImportMode,
  type BackupImportSummary,
  type CreateSyncTokenRequest,
  type CreateSyncTokenResponse,
  type HealthResponse,
  type ListFilesResponse,
  type ReadFileResponse,
  type RenameFileRequest,
  type StorageEntry,
  type StorageErrorCode,
  type SyncTokenListResponse,
  type WriteFileRequest
} from '@nebula/shared';
import { StorageError, type BackupDownload, type StorageAdapter } from './StorageAdapter';

type Endpoint = '/files' | '/file' | '/directory' | '/project' | '/attachment';

export interface LocalAdapterOptions {
  /** Token efêmero do sidecar desktop; nunca é persistido no WebView. */
  accessToken?: string;
  fetch?: typeof fetch;
}

/**
 * Implementação do StorageAdapter que conversa com o servidor local do Nebula.
 * É o único arquivo da UI autorizado a chamar `fetch`.
 */
export class LocalAdapter implements StorageAdapter {
  private readonly baseUrl: string;
  private readonly accessToken: string | null;
  private readonly fetchImpl: typeof fetch;

  constructor(baseUrl = '/api', options: LocalAdapterOptions = {}) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.accessToken = options.accessToken?.trim() || null;
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  async list(directory = ''): Promise<StorageEntry[]> {
    const response = await this.request<ListFilesResponse>(
      this.buildUrl('/files', { path: directory }),
      { method: 'GET' }
    );
    return response.entries;
  }

  async readText(path: string): Promise<string> {
    const response = await this.request<ReadFileResponse>(
      this.buildUrl('/file', { path }),
      { method: 'GET' }
    );
    return response.content;
  }

  async writeText(path: string, content: string): Promise<void> {
    const payload: WriteFileRequest = { content };
    await this.request<void>(
      this.buildUrl('/file', { path }),
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      },
      true
    );
  }

  async renameFile(path: string, newName: string): Promise<void> {
    const payload: RenameFileRequest = { name: newName };
    await this.request<void>(
      this.buildUrl('/file', { path }),
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      },
      true
    );
  }

  async deleteFile(path: string): Promise<void> {
    await this.request<void>(this.buildUrl('/file', { path }), { method: 'DELETE' }, true);
  }

  async readJson<T>(path: string): Promise<T> {
    const raw = await this.readText(path);
    try {
      return JSON.parse(raw) as T;
    } catch {
      throw new StorageError('invalid_json', `O arquivo "${path}" não contém JSON válido.`);
    }
  }

  async writeJson<T>(path: string, value: T): Promise<void> {
    let serialized: string | undefined;
    try {
      serialized = JSON.stringify(value, null, 2);
    } catch {
      throw new StorageError('invalid_json', `Não foi possível serializar "${path}" como JSON.`);
    }

    if (serialized === undefined) {
      throw new StorageError('invalid_json', `Não foi possível serializar "${path}" como JSON.`);
    }

    await this.writeText(path, `${serialized}\n`);
  }

  async readBinary(path: string): Promise<Blob> {
    const url = this.buildUrl('/attachment', { path });
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: 'GET',
        headers: this.buildHeaders({ Accept: 'image/*' })
      });
    } catch {
      throw new StorageError(
        'unavailable',
        'Não foi possível conectar ao servidor local do Nebula. Verifique se ele está em execução.'
      );
    }
    if (!response.ok) {
      throw await toStorageError(response);
    }
    return await response.blob();
  }

  async writeBinary(path: string, data: Blob): Promise<void> {
    const url = this.buildUrl('/attachment', { path });
    await this.request<void>(
      url,
      {
        method: 'PUT',
        headers: { 'Content-Type': data.type || 'application/octet-stream' },
        body: data
      },
      true
    );
  }

  async ensureDirectory(directory: string): Promise<void> {
    await this.request<void>(
      this.buildUrl('/directory', { path: directory }),
      { method: 'PUT' },
      true
    );
  }

  async deleteProject(slug: string): Promise<void> {
    await this.request<void>(
      this.buildUrl('/project', { slug }),
      { method: 'DELETE' },
      true
    );
  }

  async getWorkspaceInfo(): Promise<HealthResponse> {
    return this.request<HealthResponse>(`${this.baseUrl}/health`, { method: 'GET' });
  }

  async exportBackup(): Promise<BackupDownload> {
    const url = `${this.baseUrl}/backup/export`;
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: 'GET',
        headers: this.buildHeaders({ Accept: 'application/zip' })
      });
    } catch {
      throw new StorageError(
        'unavailable',
        'Não foi possível conectar ao servidor local do Nebula. Verifique se ele está em execução.'
      );
    }
    if (!response.ok) {
      throw await toStorageError(response);
    }

    let blob: Blob;
    try {
      blob = await response.blob();
    } catch {
      throw new StorageError('internal', 'O servidor local retornou um backup inválido.');
    }

    const disposition = response.headers.get('Content-Disposition') ?? '';
    const match = /filename="([^"\\/]+)"/i.exec(disposition);
    return {
      blob,
      fileName: match?.[1] ?? backupFileName()
    };
  }

  importBackup(archive: ArrayBuffer, mode: BackupImportMode): Promise<BackupImportSummary> {
    return this.request<BackupImportSummary>(
      `${this.baseUrl}/backup/import?${new URLSearchParams({ mode }).toString()}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/zip' },
        body: archive
      }
    );
  }

  getAuthStatus(): Promise<AuthStatusResponse> {
    return this.request<AuthStatusResponse>(`${this.baseUrl}/auth/status`, { method: 'GET' });
  }

  setupAdmin(username: string, password: string): Promise<AuthSessionResponse> {
    return this.request<AuthSessionResponse>(`${this.baseUrl}/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
  }

  loginAdmin(username: string, password: string): Promise<AuthSessionResponse> {
    return this.request<AuthSessionResponse>(`${this.baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
  }

  logoutAdmin(): Promise<void> {
    return this.request<void>(`${this.baseUrl}/auth/logout`, { method: 'POST' }, true);
  }

  listSyncTokens(): Promise<SyncTokenListResponse> {
    return this.request<SyncTokenListResponse>(`${this.baseUrl}/sync/tokens`, { method: 'GET' });
  }

  createSyncToken(input: CreateSyncTokenRequest): Promise<CreateSyncTokenResponse> {
    return this.request<CreateSyncTokenResponse>(`${this.baseUrl}/sync/tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    });
  }

  revokeSyncToken(id: string): Promise<void> {
    return this.request<void>(
      `${this.baseUrl}/sync/tokens/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      true
    );
  }

  private buildUrl(endpoint: Endpoint, query: Record<string, string>): string {
    return `${this.baseUrl}${endpoint}?${new URLSearchParams(query).toString()}`;
  }

  private buildHeaders(initial?: HeadersInit): Headers {
    const headers = new Headers(initial);
    if (this.accessToken !== null) {
      headers.set('Authorization', `Bearer ${this.accessToken}`);
    }
    return headers;
  }

  private async request<T>(
    url: string,
    init: RequestInit,
    allowEmptyResponse = false
  ): Promise<T> {
    const headers = this.buildHeaders(init.headers);
    headers.set('Accept', 'application/json');

    let response: Response;
    try {
      response = await this.fetchImpl(url, { ...init, headers });
    } catch {
      throw new StorageError(
        'unavailable',
        'Não foi possível conectar ao servidor local do Nebula. Verifique se ele está em execução.'
      );
    }

    if (response.status === 204 && allowEmptyResponse) {
      return undefined as T;
    }

    if (!response.ok) {
      throw await toStorageError(response);
    }

    if (response.status === 204) {
      throw new StorageError('internal', 'O servidor local retornou uma resposta vazia inesperada.');
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new StorageError('internal', 'O servidor local retornou uma resposta inválida.');
    }
  }
}

async function toStorageError(response: Response): Promise<StorageError> {
  const fallbackCode: StorageErrorCode =
    response.status === 401
      ? 'unauthorized'
      : response.status === 403
        ? 'forbidden'
        : response.status === 404
          ? 'not_found'
          : response.status === 409
            ? 'conflict'
            : response.status === 413
              ? 'payload_too_large'
              : response.status === 429
                ? 'rate_limited'
                : response.status === 503
                  ? 'unavailable'
                  : response.status === 400
                    ? 'invalid_request'
                    : 'internal';
  const fallback = new StorageError(
    fallbackCode,
    `O servidor local respondeu com erro ${response.status}.`
  );

  try {
    const body = (await response.json()) as Partial<ApiErrorBody>;
    const error = body.error;
    if (error && isStorageErrorCode(error.code) && typeof error.message === 'string') {
      return new StorageError(error.code, error.message);
    }
  } catch {
    // Resposta sem JSON (por exemplo, erro do proxy): usa a mensagem de fallback.
  }

  return fallback;
}
