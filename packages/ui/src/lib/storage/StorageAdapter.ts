import type {
  AuthSessionResponse,
  AuthStatusResponse,
  BackupImportMode,
  BackupImportSummary,
  CreateSyncTokenRequest,
  CreateSyncTokenResponse,
  HealthResponse,
  StorageEntry,
  StorageErrorCode,
  SyncTokenListResponse
} from '@nebula/shared';

export interface BackupDownload {
  blob: Blob;
  fileName: string;
}

/**
 * Fronteira única entre a UI e o armazenamento do workspace.
 * Nenhum componente deve usar `fetch` ou APIs de filesystem diretamente.
 */
export interface StorageAdapter {
  /** Lista os filhos diretos de um diretório. `''` representa a raiz do workspace. */
  list(directory?: string): Promise<StorageEntry[]>;
  readText(path: string): Promise<string>;
  writeText(path: string, content: string): Promise<void>;
  /** Renomeia um arquivo na mesma pasta, sem sobrescrever o destino. */
  renameFile(path: string, newName: string): Promise<void>;
  deleteFile(path: string): Promise<void>;
  readJson<T>(path: string): Promise<T>;
  writeJson<T>(path: string, value: T): Promise<void>;
  /** Lê um anexo binário (imagens em `anexos/`) sem passar pelo codificador de texto. */
  readBinary(path: string): Promise<Blob>;
  /** Grava um anexo binário de forma atómica; usado apenas em `anexos/`. */
  writeBinary(path: string, data: Blob): Promise<void>;
  /** Cria um diretório e os seus intermediários; é idempotente se já existir. */
  ensureDirectory(directory: string): Promise<void>;
  /** Remove exclusivamente `projetos/<slug>`; o servidor valida o alvo e o último setor. */
  deleteProject(slug: string): Promise<void>;
  /** Confirma que o servidor está disponível e devolve a raiz configurada. */
  getWorkspaceInfo(): Promise<HealthResponse>;
  /** Gera o ZIP de backup do workspace no servidor autenticado. */
  exportBackup(): Promise<BackupDownload>;
  /** Envia um ZIP de backup validado pelo servidor no modo indicado. */
  importBackup(archive: ArrayBuffer, mode: BackupImportMode): Promise<BackupImportSummary>;
  /** Consulta o estado de autenticação web (setup, login por sessão ou override). */
  getAuthStatus(): Promise<AuthStatusResponse>;
  /** Cria a primeira conta administrativa; só funciona quando o setup está aberto. */
  setupAdmin(username: string, password: string): Promise<AuthSessionResponse>;
  /** Inicia uma sessão administrativa via cookie HttpOnly. */
  loginAdmin(username: string, password: string): Promise<AuthSessionResponse>;
  /** Encerra a sessão administrativa atual. */
  logoutAdmin(): Promise<void>;
  /** Lista metadados mascarados dos tokens de sync (somente UI web autenticada). */
  listSyncTokens(): Promise<SyncTokenListResponse>;
  /** Cria um token; o valor bruto só aparece nesta resposta. */
  createSyncToken(input: CreateSyncTokenRequest): Promise<CreateSyncTokenResponse>;
  /** Revoga imediatamente um token de sync pelo identificador. */
  revokeSyncToken(id: string): Promise<void>;
}

export class StorageError extends Error {
  readonly code: StorageErrorCode;

  constructor(code: StorageErrorCode, message: string) {
    super(message);
    this.name = 'StorageError';
    this.code = code;
  }
}
