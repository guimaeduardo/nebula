import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  SERVER_METADATA_DIRECTORY,
  SYNC_TOKEN_LABEL_MAX_LENGTH,
  SYNC_TOKEN_MAX_COUNT,
  SYNC_TOKEN_PREFIX_LENGTH,
  type SyncTokenMetadata
} from '@nebula/shared';
import { digestSecret } from '../auth';

const STORE_VERSION = 1;
const TOKEN_ID_PATTERN = /^[a-f0-9]{32}$/;
const TOKEN_HASH_PATTERN = /^[a-f0-9]{64}$/;
const USAGE_FLUSH_DELAY_MS = 1000;
const USAGE_RETRY_DELAY_MS = 5000;

export interface StoredSyncToken extends SyncTokenMetadata {
  /** SHA-256 hexadecimal do token completo; nunca o valor bruto. */
  hash: string;
}

export interface SyncTokenCandidate {
  id: string;
  digest: Buffer;
}

export interface CreatedSyncToken {
  token: string;
  syncToken: SyncTokenMetadata;
}

export type SyncTokenStoreErrorCode =
  | 'invalid_request'
  | 'not_found'
  | 'conflict'
  | 'unavailable';

export class SyncTokenStoreError extends Error {
  readonly code: SyncTokenStoreErrorCode;

  constructor(code: SyncTokenStoreErrorCode, message: string) {
    super(message);
    this.name = 'SyncTokenStoreError';
    this.code = code;
  }
}

export interface SyncTokenStoreOptions {
  now?: () => number;
  usageFlushDelayMs?: number;
}

interface StoreFile {
  version: typeof STORE_VERSION;
  tokens: StoredSyncToken[];
}

/**
 * Armazenamento server-only dos tokens de sync em um único JSON atômico.
 * O segredo bruto só existe durante a criação; o arquivo guarda apenas hashes.
 */
export class SyncTokenStore {
  private readonly filePath: string;
  private readonly now: () => number;
  private readonly usageFlushDelayMs: number;
  private tokens: StoredSyncToken[] = [];
  private available = true;
  private writeQueue: Promise<void> = Promise.resolve();
  private mutationQueue: Promise<void> = Promise.resolve();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly dirtyUsage = new Map<string, number>();
  private usageGeneration = 0;

  private constructor(filePath: string, options: SyncTokenStoreOptions) {
    this.filePath = filePath;
    this.now = options.now ?? Date.now;
    this.usageFlushDelayMs = options.usageFlushDelayMs ?? USAGE_FLUSH_DELAY_MS;
  }

  static async open(
    filePath: string,
    options: SyncTokenStoreOptions = {}
  ): Promise<SyncTokenStore> {
    const store = new SyncTokenStore(filePath, options);
    try {
      const raw = await readFile(filePath, 'utf8');
      store.tokens = parseStoreFile(raw);
    } catch (error) {
      if (isNodeError(error) && error.code === 'ENOENT') {
        return store;
      }
      store.available = false;
    }
    return store;
  }

  get isAvailable(): boolean {
    return this.available;
  }

  get path(): string {
    return this.filePath;
  }

  list(): SyncTokenMetadata[] {
    this.assertAvailable();
    return this.tokens.map(toMetadata);
  }

  activeCandidates(nowMs: number): SyncTokenCandidate[] {
    if (!this.available) {
      return [];
    }
    const candidates: SyncTokenCandidate[] = [];
    for (const token of this.tokens) {
      if (!isExpired(token, nowMs)) {
        candidates.push({ id: token.id, digest: Buffer.from(token.hash, 'hex') });
      }
    }
    return candidates;
  }

  hasActiveTokens(nowMs: number): boolean {
    if (!this.available) {
      return false;
    }
    return this.tokens.some((token) => !isExpired(token, nowMs));
  }

  async create(input: { label: string; expiresAt?: string | null }): Promise<CreatedSyncToken> {
    return this.runMutation(async () => {
      this.assertAvailable();
      if (this.tokens.length >= SYNC_TOKEN_MAX_COUNT) {
        throw new SyncTokenStoreError(
          'conflict',
          `O limite de ${SYNC_TOKEN_MAX_COUNT} tokens de sync foi atingido.`
        );
      }
      const nowMs = this.now();
      const label = normalizeLabel(input.label);
      const expiresAt = normalizeExpiry(input.expiresAt, nowMs);
      const rawToken = `nbs_${randomBytes(32).toString('base64url')}`;
      const record: StoredSyncToken = {
        id: randomBytes(16).toString('hex'),
        label,
        prefix: rawToken.slice(0, SYNC_TOKEN_PREFIX_LENGTH),
        hash: digestSecret(rawToken).toString('hex'),
        createdAt: new Date(nowMs).toISOString(),
        lastUsedAt: null,
        expiresAt
      };
      this.tokens.push(record);
      try {
        await this.enqueuePersist();
      } catch {
        this.failClosed();
        throw new SyncTokenStoreError(
          'unavailable',
          'Não foi possível persistir o novo token de sync.'
        );
      }
      return { token: rawToken, syncToken: toMetadata(record) };
    });
  }

  async revoke(id: string): Promise<boolean> {
    return this.runMutation(async () => {
      this.assertAvailable();
      const index = this.tokens.findIndex((token) => token.id === id);
      if (index === -1) {
        return false;
      }
      this.tokens.splice(index, 1);
      this.dirtyUsage.delete(id);
      try {
        await this.enqueuePersist();
      } catch {
        this.failClosed();
        throw new SyncTokenStoreError(
          'unavailable',
          'Não foi possível persistir a revogação do token de sync.'
        );
      }
      return true;
    });
  }

  /**
   * Atualiza lastUsedAt apenas em memória e agenda uma gravação coalescida.
   * O flush seguinte relê `this.tokens`, portanto um token revogado nunca é
   * reintroduzido por um timer atrasado.
   */
  recordUsage(id: string, usedAtMs: number): void {
    if (!this.available) {
      return;
    }
    const token = this.tokens.find((candidate) => candidate.id === id);
    if (token === undefined) {
      return;
    }
    if (token.lastUsedAt !== null && Date.parse(token.lastUsedAt) >= usedAtMs) {
      return;
    }
    token.lastUsedAt = new Date(usedAtMs).toISOString();
    this.usageGeneration += 1;
    this.dirtyUsage.set(id, this.usageGeneration);
    this.scheduleUsageFlush(this.usageFlushDelayMs);
  }

  /** Força o flush pendente; usado no shutdown e em testes. */
  async flushUsage(): Promise<void> {
    this.clearFlushTimer();
    if (!this.available || this.dirtyUsage.size === 0) {
      return;
    }
    const generations = new Map(this.dirtyUsage);
    try {
      await this.enqueuePersist();
    } catch {
      this.scheduleUsageFlush(USAGE_RETRY_DELAY_MS);
      return;
    }
    for (const [id, generation] of generations) {
      if (
        this.dirtyUsage.get(id) === generation &&
        this.tokens.some((token) => token.id === id)
      ) {
        this.dirtyUsage.delete(id);
      }
    }
    if (this.dirtyUsage.size > 0) {
      this.scheduleUsageFlush(this.usageFlushDelayMs);
    }
  }

  close(): void {
    this.clearFlushTimer();
  }

  private scheduleUsageFlush(delayMs: number): void {
    if (this.flushTimer !== null || !this.available) {
      return;
    }
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flushUsage();
    }, delayMs);
    this.flushTimer.unref?.();
  }

  private clearFlushTimer(): void {
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
  }

  private failClosed(): void {
    this.available = false;
    this.tokens = [];
    this.dirtyUsage.clear();
    this.clearFlushTimer();
  }

  private assertAvailable(): void {
    if (!this.available) {
      throw new SyncTokenStoreError(
        'unavailable',
        'O armazenamento de tokens de sync está indisponível.'
      );
    }
  }

  private runMutation<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.mutationQueue.then(operation, operation);
    this.mutationQueue = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  private enqueuePersist(): Promise<void> {
    const run = this.writeQueue.then(async () => {
      this.assertAvailable();
      // Serializa o estado atual no momento da execução, nunca um snapshot antigo.
      const payload: StoreFile = { version: STORE_VERSION, tokens: this.tokens };
      await writeFileAtomic(this.filePath, `${JSON.stringify(payload, null, 2)}\n`);
    });
    this.writeQueue = run.catch(() => undefined);
    return run;
  }
}

export function syncTokenStorePath(workspaceRoot: string): string {
  return path.join(workspaceRoot, SERVER_METADATA_DIRECTORY, 'sync-tokens.json');
}

function toMetadata(token: StoredSyncToken): SyncTokenMetadata {
  return {
    id: token.id,
    label: token.label,
    prefix: token.prefix,
    createdAt: token.createdAt,
    lastUsedAt: token.lastUsedAt,
    expiresAt: token.expiresAt
  };
}

function isExpired(token: StoredSyncToken, nowMs: number): boolean {
  return token.expiresAt !== null && Date.parse(token.expiresAt) <= nowMs;
}

function normalizeLabel(value: string): string {
  const label = value.trim();
  if (
    label.length === 0 ||
    label.length > SYNC_TOKEN_LABEL_MAX_LENGTH ||
    /[\u0000-\u001f\u007f]/.test(label)
  ) {
    throw new SyncTokenStoreError(
      'invalid_request',
      `O rótulo deve ter entre 1 e ${SYNC_TOKEN_LABEL_MAX_LENGTH} caracteres.`
    );
  }
  return label;
}

function normalizeExpiry(value: string | null | undefined, nowMs: number): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new SyncTokenStoreError('invalid_request', 'A expiração informada é inválida.');
  }
  const expiresAtMs = Date.parse(value);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
    throw new SyncTokenStoreError(
      'invalid_request',
      'A expiração deve ser uma data futura em formato ISO 8601.'
    );
  }
  return new Date(expiresAtMs).toISOString();
}

function parseStoreFile(raw: string): StoredSyncToken[] {
  const parsed: unknown = JSON.parse(raw);
  if (
    !isRecord(parsed) ||
    parsed.version !== STORE_VERSION ||
    !Array.isArray(parsed.tokens) ||
    parsed.tokens.length > SYNC_TOKEN_MAX_COUNT
  ) {
    throw new Error('Formato inválido do arquivo de tokens.');
  }
  const ids = new Set<string>();
  const tokens: StoredSyncToken[] = [];
  for (const entry of parsed.tokens) {
    if (!isRecord(entry)) {
      throw new Error('Token armazenado inválido.');
    }
    if (
      typeof entry.id !== 'string' ||
      !TOKEN_ID_PATTERN.test(entry.id) ||
      ids.has(entry.id) ||
      typeof entry.label !== 'string' ||
      entry.label.length === 0 ||
      entry.label.length > SYNC_TOKEN_LABEL_MAX_LENGTH ||
      typeof entry.prefix !== 'string' ||
      entry.prefix.length === 0 ||
      entry.prefix.length > 32 ||
      typeof entry.hash !== 'string' ||
      !TOKEN_HASH_PATTERN.test(entry.hash) ||
      !isIsoDate(entry.createdAt) ||
      !(entry.lastUsedAt === null || isIsoDate(entry.lastUsedAt)) ||
      !(entry.expiresAt === null || isIsoDate(entry.expiresAt))
    ) {
      throw new Error('Token armazenado inválido.');
    }
    ids.add(entry.id);
    tokens.push({
      id: entry.id,
      label: entry.label,
      prefix: entry.prefix,
      hash: entry.hash,
      createdAt: entry.createdAt,
      lastUsedAt: entry.lastUsedAt,
      expiresAt: entry.expiresAt
    });
  }
  return tokens;
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error;
}

async function writeFileAtomic(filePath: string, content: string): Promise<void> {
  const directory = path.dirname(filePath);
  await mkdir(directory, { recursive: true });
  const temporaryPath = path.join(
    directory,
    `.${path.basename(filePath)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
  );
  try {
    await writeFile(temporaryPath, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    await rename(temporaryPath, filePath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
}
