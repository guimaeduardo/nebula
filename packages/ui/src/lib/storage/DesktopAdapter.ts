import type {
  AuthSessionResponse,
  AuthStatusResponse,
  BackupImportMode,
  BackupImportSummary,
  CreateSyncTokenRequest,
  CreateSyncTokenResponse,
  HealthResponse,
  StorageEntry,
  SyncTokenListResponse
} from '@nebula/shared';
import { LocalAdapter } from './LocalAdapter';
import { StorageError, type BackupDownload, type StorageAdapter } from './StorageAdapter';

interface DesktopStorageInfo {
  baseUrl: string;
  accessToken: string;
}

/**
 * Detecta o WebView do Tauri sem carregar a API desktop no navegador comum.
 * O Tauri injeta `__TAURI_INTERNALS__` mesmo sem `withGlobalTauri`.
 */
export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Adaptador da UI empacotada: descobre o sidecar iniciado pelo Rust e delega
 * todas as operações ao LocalAdapter. Não acessa filesystem nem shell.
 */
export class DesktopAdapter implements StorageAdapter {
  private delegate: Promise<LocalAdapter> | null = null;

  list(directory = ''): Promise<StorageEntry[]> {
    return this.withDelegate((adapter) => adapter.list(directory));
  }

  readText(path: string): Promise<string> {
    return this.withDelegate((adapter) => adapter.readText(path));
  }

  writeText(path: string, content: string): Promise<void> {
    return this.withDelegate((adapter) => adapter.writeText(path, content));
  }

  renameFile(path: string, newName: string): Promise<void> {
    return this.withDelegate((adapter) => adapter.renameFile(path, newName));
  }

  deleteFile(path: string): Promise<void> {
    return this.withDelegate((adapter) => adapter.deleteFile(path));
  }

  readJson<T>(path: string): Promise<T> {
    return this.withDelegate((adapter) => adapter.readJson<T>(path));
  }

  writeJson<T>(path: string, value: T): Promise<void> {
    return this.withDelegate((adapter) => adapter.writeJson<T>(path, value));
  }

  readBinary(path: string): Promise<Blob> {
    return this.withDelegate((adapter) => adapter.readBinary(path));
  }

  writeBinary(path: string, data: Blob): Promise<void> {
    return this.withDelegate((adapter) => adapter.writeBinary(path, data));
  }

  ensureDirectory(directory: string): Promise<void> {
    return this.withDelegate((adapter) => adapter.ensureDirectory(directory));
  }

  deleteProject(slug: string): Promise<void> {
    return this.withDelegate((adapter) => adapter.deleteProject(slug));
  }

  getWorkspaceInfo(): Promise<HealthResponse> {
    return this.withDelegate((adapter) => adapter.getWorkspaceInfo());
  }

  exportBackup(): Promise<BackupDownload> {
    return this.withDelegate((adapter) => adapter.exportBackup());
  }

  importBackup(archive: ArrayBuffer, mode: BackupImportMode): Promise<BackupImportSummary> {
    return this.withDelegate((adapter) => adapter.importBackup(archive, mode));
  }

  getAuthStatus(): Promise<AuthStatusResponse> {
    return Promise.resolve({ setupRequired: false, authenticated: true, authMode: 'session' });
  }

  setupAdmin(_username: string, _password: string): Promise<AuthSessionResponse> {
    return Promise.reject(new StorageError('unavailable', 'O setup web não existe no desktop.'));
  }

  loginAdmin(_username: string, _password: string): Promise<AuthSessionResponse> {
    return Promise.reject(new StorageError('unavailable', 'O login web não existe no desktop.'));
  }

  logoutAdmin(): Promise<void> {
    return Promise.resolve();
  }

  listSyncTokens(): Promise<SyncTokenListResponse> {
    return Promise.reject(
      new StorageError('unavailable', 'A gestão de tokens de sync está disponível apenas na UI web.')
    );
  }

  createSyncToken(_input: CreateSyncTokenRequest): Promise<CreateSyncTokenResponse> {
    return Promise.reject(
      new StorageError('unavailable', 'A gestão de tokens de sync está disponível apenas na UI web.')
    );
  }

  revokeSyncToken(_id: string): Promise<void> {
    return Promise.reject(
      new StorageError('unavailable', 'A gestão de tokens de sync está disponível apenas na UI web.')
    );
  }

  private async withDelegate<T>(operation: (adapter: LocalAdapter) => Promise<T>): Promise<T> {
    const adapter = await this.getDelegate();
    return operation(adapter);
  }

  private getDelegate(): Promise<LocalAdapter> {
    if (this.delegate === null) {
      this.delegate = this.connect().catch((error: unknown) => {
        this.delegate = null;
        throw error;
      });
    }
    return this.delegate;
  }

  private async connect(): Promise<LocalAdapter> {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const info = await invoke<DesktopStorageInfo>('desktop_storage_info');
      if (
        typeof info?.baseUrl !== 'string' ||
        !/^http:\/\/127\.0\.0\.1:\d+\/api$/.test(info.baseUrl) ||
        typeof info.accessToken !== 'string' ||
        info.accessToken.length === 0
      ) {
        throw new Error('Configuração de armazenamento desktop inválida.');
      }
      return new LocalAdapter(info.baseUrl, { accessToken: info.accessToken });
    } catch (error) {
      const detail =
        typeof error === 'string'
          ? error
          : error instanceof Error && error.message.length > 0
            ? error.message
            : '';
      throw new StorageError(
        'unavailable',
        detail.length > 0
          ? `Não foi possível iniciar o armazenamento local do Nebula: ${detail}`
          : 'Não foi possível iniciar o armazenamento local do Nebula.'
      );
    }
  }
}

export function createStorageAdapter(): StorageAdapter {
  return isTauriRuntime() ? new DesktopAdapter() : new LocalAdapter();
}
