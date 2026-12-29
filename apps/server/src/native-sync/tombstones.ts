import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { open, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NativeSyncError, internalError } from './errors';
import { normalizeSyncPath } from './path-policy';
import type { WorkspaceFs } from './workspace-fs';

export interface SyncTombstoneRecord {
  deletedAt: number;
}

export type SyncTombstoneMap = Record<string, SyncTombstoneRecord>;

const TOMBSTONE_FILE_NAME = 'sync-tombstones.json';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isErrno(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

function parseTombstoneFile(raw: string): SyncTombstoneMap {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw internalError('O arquivo de tombstones do sync está corrompido.', error);
  }
  if (!isRecord(parsed) || !isRecord(parsed.tombstones)) {
    throw internalError('O arquivo de tombstones do sync está corrompido.');
  }

  const result = Object.create(null) as SyncTombstoneMap;
  for (const [key, value] of Object.entries(parsed.tombstones)) {
    let normalized: string;
    try {
      normalized = normalizeSyncPath(key);
    } catch (error) {
      throw internalError('O arquivo de tombstones contém um caminho inválido.', error);
    }
    if (normalized !== key || !isRecord(value) || !isTimestamp(value.deletedAt)) {
      throw internalError('O arquivo de tombstones contém uma entrada inválida.');
    }
    result[key] = { deletedAt: value.deletedAt };
  }
  return result;
}

/**
 * Persistência serializada dos tombstones em `.nebula/sync-tombstones.json`.
 * Toda alteração usa um temporário dentro do workspace e rename atômico.
 */
export class TombstoneStore {
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly fs: WorkspaceFs) {}

  list(): Promise<SyncTombstoneMap> {
    return this.enqueue(() => this.readUnlocked());
  }

  async set(relativePath: string, deletedAt: number): Promise<SyncTombstoneRecord | null> {
    return this.enqueue(async () => {
      const tombstones = await this.readUnlocked();
      const previous = Object.hasOwn(tombstones, relativePath)
        ? (tombstones[relativePath] ?? null)
        : null;
      tombstones[relativePath] = { deletedAt };
      await this.persistUnlocked(tombstones);
      return previous;
    });
  }

  remove(relativePath: string): Promise<void> {
    return this.enqueue(async () => {
      const tombstones = await this.readUnlocked();
      if (!Object.hasOwn(tombstones, relativePath)) {
        return;
      }
      delete tombstones[relativePath];
      await this.persistUnlocked(tombstones);
    });
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation);
    this.queue = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  private async tombstoneFilePath(): Promise<string> {
    const metadataDirectory = await this.fs.ensureDirectory('.nebula');
    return path.join(metadataDirectory, TOMBSTONE_FILE_NAME);
  }

  private async readUnlocked(): Promise<SyncTombstoneMap> {
    const filePath = await this.tombstoneFilePath();
    let handle;
    try {
      handle = await open(filePath, constants.O_RDONLY | constants.O_NOFOLLOW);
    } catch (error) {
      if (isErrno(error, 'ENOENT')) {
        return Object.create(null) as SyncTombstoneMap;
      }
      throw internalError('Não foi possível ler os tombstones do sync.', error);
    }

    try {
      const info = await handle.stat();
      if (!info.isFile()) {
        throw internalError('O caminho de tombstones do sync não é um arquivo comum.');
      }
      return parseTombstoneFile(await handle.readFile('utf8'));
    } catch (error) {
      if (error instanceof NativeSyncError) {
        throw error;
      }
      throw internalError('Não foi possível ler os tombstones do sync.', error);
    } finally {
      await handle.close().catch(() => undefined);
    }
  }

  private async persistUnlocked(tombstones: SyncTombstoneMap): Promise<void> {
    const filePath = await this.tombstoneFilePath();
    const stagingDirectory = await this.fs.ensureStagingDirectory();
    const temporaryPath = path.join(stagingDirectory, `${randomUUID()}.part`);
    const ordered = Object.create(null) as SyncTombstoneMap;
    for (const key of Object.keys(tombstones).sort()) {
      const record = tombstones[key];
      if (record !== undefined) {
        ordered[key] = record;
      }
    }
    const serialized = `${JSON.stringify({ tombstones: ordered }, null, 2)}\n`;
    let renamed = false;

    try {
      await writeFile(temporaryPath, serialized, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
      await rename(temporaryPath, filePath);
      renamed = true;
    } catch (error) {
      throw internalError('Não foi possível persistir os tombstones do sync.', error);
    } finally {
      if (!renamed) {
        await rm(temporaryPath, { force: true }).catch(() => undefined);
      }
    }
  }
}
