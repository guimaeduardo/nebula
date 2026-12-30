export const SYNC_TOKEN_MAX_COUNT = 100;
export const SYNC_TOKEN_LABEL_MAX_LENGTH = 80;
export const SYNC_TOKEN_PREFIX_LENGTH = 12;

/** Metadados públicos de um token de sync; nunca inclui o segredo nem o hash. */
export interface SyncTokenMetadata {
  id: string;
  label: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
}

export interface SyncTokenListResponse {
  tokens: SyncTokenMetadata[];
  /** true quando NEBULA_SYNC_TOKEN está ativo e não pode ser revogado pela UI. */
  staticTokenConfigured: boolean;
}

export interface CreateSyncTokenRequest {
  label: string;
  /** Instante ISO 8601 futuro; ausente cria um token sem expiração. */
  expiresAt?: string;
}

/** Resposta de criação: `token` é o único valor secreto e só é emitido aqui. */
export interface CreateSyncTokenResponse {
  token: string;
  syncToken: SyncTokenMetadata;
}
