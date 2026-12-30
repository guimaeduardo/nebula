import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { SERVER_METADATA_DIRECTORY } from '@nebula/shared';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;
const USERNAME_MAX_LENGTH = 64;
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_BYTES = 512;

export interface AdminRecord {
  username: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

export type AdminStoreStatus = 'missing' | 'ready' | 'invalid';

export class AdminCredentialError extends Error {
  readonly code: 'conflict' | 'invalid_request' | 'unavailable';

  constructor(code: 'conflict' | 'invalid_request' | 'unavailable', message: string) {
    super(message);
    this.name = 'AdminCredentialError';
    this.code = code;
  }
}

export class AdminCredentialStore {
  private readonly filePath: string | null;
  private readonly now: () => number;
  private record: AdminRecord | null = null;
  private status: AdminStoreStatus = 'missing';
  private queue: Promise<void> = Promise.resolve();

  private constructor(filePath: string | null, now: () => number) {
    this.filePath = filePath;
    this.now = now;
  }

  static inMemory(now: () => number = Date.now): AdminCredentialStore {
    return new AdminCredentialStore(null, now);
  }

  static async open(filePath: string, now: () => number = Date.now): Promise<AdminCredentialStore> {
    const store = new AdminCredentialStore(filePath, now);
    try {
      const raw = await readFile(filePath, 'utf8');
      store.record = parseRecord(raw);
      store.status = 'ready';
    } catch (error) {
      if (isNodeError(error) && error.code === 'ENOENT') {
        store.status = 'missing';
        return store;
      }
      store.status = 'invalid';
    }
    return store;
  }

  get storeStatus(): AdminStoreStatus {
    return this.status;
  }

  get hasAccount(): boolean {
    return this.status === 'ready' && this.record !== null;
  }

  get username(): string | null {
    return this.record?.username ?? null;
  }

  async create(usernameInput: string, password: string): Promise<AdminRecord> {
    return this.runExclusive(async () => {
      if (this.status === 'invalid') {
        throw new AdminCredentialError(
          'unavailable',
          'O arquivo de credenciais administrativas está inválido. Recupere-o antes de continuar.'
        );
      }
      // Rechecagem dentro do mutex: duas configurações concorrentes nunca
      // podem sobrescrever a primeira conta.
      if (this.status === 'ready' && this.record !== null) {
        throw new AdminCredentialError('conflict', 'A conta administrativa já foi configurada.');
      }
      const username = normalizeUsername(usernameInput);
      assertPassword(password);
      const nowIso = new Date(this.now()).toISOString();
      const record: AdminRecord = {
        username,
        passwordHash: hashPassword(password),
        createdAt: nowIso,
        updatedAt: nowIso
      };
      if (this.filePath === null) {
        this.record = record;
        this.status = 'ready';
        return record;
      }
      try {
        await writeFileAtomic(this.filePath, `${JSON.stringify(record, null, 2)}\n`);
      } catch {
        throw new AdminCredentialError(
          'unavailable',
          'Não foi possível persistir a conta administrativa.'
        );
      }
      this.record = record;
      this.status = 'ready';
      return record;
    });
  }

  verify(username: string, password: string): boolean {
    if (this.status !== 'ready' || this.record === null) {
      verifyPassword(password, DUMMY_PASSWORD_HASH);
      return false;
    }
    const parsed = parsePasswordHash(this.record.passwordHash);
    const derived = scryptSync(password, parsed.salt, SCRYPT_KEY_LENGTH, {
      N: parsed.n,
      r: parsed.r,
      p: parsed.p,
      maxmem: SCRYPT_MAXMEM
    });
    const passwordMatches = timingSafeEqual(derived, parsed.hash);
    const usernameMatches = timingSafeEqual(
      createHash('sha256').update(username.trim(), 'utf8').digest(),
      createHash('sha256').update(this.record.username, 'utf8').digest()
    );
    return passwordMatches && usernameMatches;
  }

  private runExclusive<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation, operation);
    this.queue = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }
}

export function adminCredentialPath(workspaceRoot: string): string {
  return path.join(workspaceRoot, SERVER_METADATA_DIRECTORY, 'admin.json');
}

function normalizeUsername(value: string): string {
  const username = value.trim();
  if (
    username.length === 0 ||
    username.length > USERNAME_MAX_LENGTH ||
    /[\u0000-\u001f\u007f]/.test(username)
  ) {
    throw new AdminCredentialError(
      'invalid_request',
      `O usuário deve ter entre 1 e ${USERNAME_MAX_LENGTH} caracteres.`
    );
  }
  return username;
}

function assertPassword(password: string): void {
  const length = [...password].length;
  if (length < PASSWORD_MIN_LENGTH) {
    throw new AdminCredentialError(
      'invalid_request',
      `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`
    );
  }
  if (Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) {
    throw new AdminCredentialError('invalid_request', 'A senha excede o tamanho máximo permitido.');
  }
}

const DUMMY_PASSWORD_HASH = hashPassword('nebula-dummy-password');

function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, SCRYPT_KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

function verifyPassword(password: string, encoded: string): boolean {
  const parsed = parsePasswordHash(encoded);
  const derived = scryptSync(password, parsed.salt, parsed.hash.length, {
    N: parsed.n,
    r: parsed.r,
    p: parsed.p,
    maxmem: SCRYPT_MAXMEM
  });
  return timingSafeEqual(derived, parsed.hash);
}

function parsePasswordHash(encoded: string): {
  n: number;
  r: number;
  p: number;
  salt: Buffer;
  hash: Buffer;
} {
  const parts = encoded.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    throw new AdminCredentialError('unavailable', 'Formato de credencial administrativa inválido.');
  }
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = Buffer.from(parts[4] ?? '', 'base64url');
  const hash = Buffer.from(parts[5] ?? '', 'base64url');
  if (
    !Number.isInteger(n) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    n <= 1 ||
    r <= 0 ||
    p <= 0 ||
    salt.length < 16 ||
    hash.length < 32
  ) {
    throw new AdminCredentialError('unavailable', 'Formato de credencial administrativa inválido.');
  }
  return { n, r, p, salt, hash };
}

function parseRecord(raw: string): AdminRecord {
  const value: unknown = JSON.parse(raw);
  if (!isRecord(value)) {
    throw new Error('Registro administrativo inválido.');
  }
  if (
    typeof value.username !== 'string' ||
    value.username.length === 0 ||
    value.username.length > USERNAME_MAX_LENGTH ||
    typeof value.passwordHash !== 'string' ||
    !isIsoDate(value.createdAt) ||
    !isIsoDate(value.updatedAt)
  ) {
    throw new Error('Registro administrativo inválido.');
  }
  parsePasswordHash(value.passwordHash);
  return {
    username: value.username,
    passwordHash: value.passwordHash,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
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
