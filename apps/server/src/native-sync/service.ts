import { createHash, randomUUID } from 'node:crypto';
import type { Stats } from 'node:fs';
import {
  lstat,
  open,
  readdir,
  rename,
  rm,
  unlink,
  utimes,
  type FileHandle
} from 'node:fs/promises';
import path from 'node:path';
import { isValidPathSegmentName } from '@nebula/shared';
import { NativeSyncError, conflict, internalError, invalidRequest, notFound } from './errors';
import {
  isIgnoredDirectory,
  isIgnoredFileName,
  normalizeSyncPath
} from './path-policy';
import type { SyncTombstoneMap, TombstoneStore } from './tombstones';
import type { WorkspaceFs } from './workspace-fs';

export const NATIVE_SYNC_VERSION = 1;

export interface NativeSyncManifestFile {
  hash: string;
  mtime: number;
  size: number;
}

export interface NativeSyncManifest {
  version: typeof NATIVE_SYNC_VERSION;
  generatedAt: string;
  files: Record<string, NativeSyncManifestFile>;
  tombstones: SyncTombstoneMap;
}

export interface NativeSyncDownload {
  hash: string;
  mtime: number;
  size: number;
  handle: FileHandle;
}

export interface NativeSyncPutResult {
  ok: true;
  path: string;
  hash: string;
  mtime: number;
  size: number;
}

export interface NativeSyncDeleteResult {
  ok: true;
  path: string;
  deletedAt: number;
}

interface Digest {
  hash: string;
  mtime: number;
  size: number;
}

interface StagedFile {
  temporaryPath: string;
  hash: string;
  size: number;
}

function epochMillis(info: Stats): number {
  return Math.max(0, Math.floor(info.mtimeMs));
}

function isErrno(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

function joinRelative(directory: string, name: string): string {
  return directory === '' ? name : `${directory}/${name}`;
}

function isSafeDirectoryName(name: string): boolean {
  return isValidPathSegmentName(name) && !isIgnoredDirectory(name);
}

async function hashHandle(handle: FileHandle): Promise<string> {
  const hash = createHash('sha256');
  const stream = handle.createReadStream({ autoClose: false, start: 0 });
  for await (const chunk of stream) {
    hash.update(chunk as Buffer);
  }
  return hash.digest('hex');
}

async function writeAll(handle: FileHandle, chunk: Buffer): Promise<void> {
  let offset = 0;
  while (offset < chunk.length) {
    const { bytesWritten } = await handle.write(chunk, offset, chunk.length - offset);
    if (bytesWritten <= 0) {
      throw new Error('A escrita no arquivo temporário não avançou.');
    }
    offset += bytesWritten;
  }
}

export class NativeSyncService {
  private readonly pathQueues = new Map<string, Promise<void>>();

  constructor(
    private readonly fs: WorkspaceFs,
    private readonly tombstones: TombstoneStore,
    private readonly now: () => number = Date.now
  ) {}

  async manifest(): Promise<NativeSyncManifest> {
    const files = Object.create(null) as Record<string, NativeSyncManifestFile>;
    await this.walkFiles('', files);
    const tombstones = await this.tombstones.list();
    return {
      version: NATIVE_SYNC_VERSION,
      generatedAt: new Date(this.now()).toISOString(),
      files,
      tombstones
    };
  }

  async openFile(inputPath: string): Promise<NativeSyncDownload> {
    const relativePath = normalizeSyncPath(inputPath);
    const opened = await this.fs.openForRead(relativePath);
    if (opened === null) {
      throw notFound(relativePath);
    }

    try {
      const hash = await hashHandle(opened.handle);
      const info = await opened.handle.stat();
      return {
        hash,
        mtime: epochMillis(info),
        size: info.size,
        handle: opened.handle
      };
    } catch (error) {
      await opened.handle.close().catch(() => undefined);
      throw internalError('Não foi possível calcular o hash do arquivo.', error);
    }
  }

  async putFile(
    inputPath: string,
    body: ReadableStream<Uint8Array> | null,
    options: { baseHash?: string; mtime?: number } = {}
  ): Promise<NativeSyncPutResult> {
    const relativePath = normalizeSyncPath(inputPath);
    await this.assertBaseHash(relativePath, options.baseHash);

    let staged: StagedFile;
    try {
      staged = await this.stageBody(body);
    } catch (error) {
      if (error instanceof NativeSyncError) {
        throw error;
      }
      throw internalError('Não foi possível gravar o arquivo temporário.', error);
    }

    let committed = false;
    let finalMtime = 0;
    let finalSize = staged.size;
    try {
      await this.withPathLock(relativePath, async () => {
        // Revalida sob lock: outra escrita pode ter vencido enquanto o corpo era enviado.
        await this.assertBaseHash(relativePath, options.baseHash);
        const parent = await this.fs.ensureParent(relativePath);
        await this.fs.locateFile(relativePath);

        if (options.mtime !== undefined) {
          try {
            const seconds = options.mtime / 1000;
            await utimes(staged.temporaryPath, seconds, seconds);
          } catch {
            throw invalidRequest('X-Nebula-Mtime inválido para o sistema de arquivos.');
          }
        }

        const destination = path.join(parent, relativePath.slice(relativePath.lastIndexOf('/') + 1));
        try {
          await rename(staged.temporaryPath, destination);
        } catch (error) {
          throw internalError('Não foi possível mover o arquivo para o destino.', error);
        }
        committed = true;
        await this.tombstones.remove(relativePath);

        const written = await this.fs.locateFile(relativePath);
        if (written === null) {
          throw internalError('O arquivo gravado não foi encontrado.');
        }
        finalMtime = epochMillis(written.info);
        finalSize = written.info.size;
      });

      return {
        ok: true,
        path: relativePath,
        hash: staged.hash,
        mtime: finalMtime,
        size: finalSize
      };
    } catch (error) {
      if (error instanceof NativeSyncError) {
        throw error;
      }
      throw internalError('Não foi possível finalizar a gravação do arquivo.', error);
    } finally {
      if (!committed) {
        await rm(staged.temporaryPath, { force: true }).catch(() => undefined);
      }
    }
  }

  async deleteFile(
    inputPath: string,
    options: { deletedAt?: number; baseHash?: string } = {}
  ): Promise<NativeSyncDeleteResult> {
    const relativePath = normalizeSyncPath(inputPath);

    return this.withPathLock(relativePath, async () => {
      const current = await this.readDigest(relativePath);
      if (
        current !== null &&
        options.baseHash !== undefined &&
        current.hash !== options.baseHash
      ) {
        throw conflict(current.hash, current.mtime);
      }

      const deletedAt = options.deletedAt ?? this.now();
      const previous = await this.tombstones.set(relativePath, deletedAt);
      const located = await this.fs.locateFile(relativePath);
      if (located !== null) {
        try {
          await unlink(located.absolutePath);
        } catch (error) {
          if (!isErrno(error, 'ENOENT')) {
            if (previous === null) {
              await this.tombstones.remove(relativePath).catch(() => undefined);
            } else {
              await this.tombstones.set(relativePath, previous.deletedAt).catch(() => undefined);
            }
            throw internalError('Não foi possível remover o arquivo do workspace.', error);
          }
        }
      }

      return { ok: true, path: relativePath, deletedAt };
    });
  }

  private async walkFiles(
    relativeDirectory: string,
    result: Record<string, NativeSyncManifestFile>,
    foldedPaths: Map<string, string> = new Map()
  ): Promise<void> {
    const absoluteDirectory =
      relativeDirectory === ''
        ? this.fs.root
        : path.join(this.fs.root, ...relativeDirectory.split('/'));
    let entries;
    try {
      entries = await readdir(absoluteDirectory, { withFileTypes: true });
    } catch (error) {
      if (isErrno(error, 'ENOENT') || isErrno(error, 'ENOTDIR')) {
        return;
      }
      throw internalError('Não foi possível listar o workspace para o manifesto.', error);
    }

    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const seenNames = new Map<string, string>();
    for (const entry of entries) {
      const foldedName = entry.name.toLowerCase();
      const existingName = seenNames.get(foldedName);
      if (existingName !== undefined && existingName !== entry.name) {
        throw internalError(
          `O workspace contém caminhos que colidem sem diferenciar maiúsculas/minúsculas: ` +
            `"${joinRelative(relativeDirectory, existingName)}" e ` +
            `"${joinRelative(relativeDirectory, entry.name)}".`
        );
      }
      seenNames.set(foldedName, entry.name);

      if (entry.isSymbolicLink()) {
        continue;
      }
      const relativePath = joinRelative(relativeDirectory, entry.name);
      const absolutePath = path.join(absoluteDirectory, entry.name);

      let info: Stats;
      try {
        info = await lstat(absolutePath);
      } catch (error) {
        if (isErrno(error, 'ENOENT')) {
          continue;
        }
        throw internalError('Não foi possível inspecionar um item do workspace.', error);
      }
      if (info.isSymbolicLink()) {
        continue;
      }

      if (info.isDirectory()) {
        if (!isSafeDirectoryName(entry.name)) {
          continue;
        }
        await this.walkFiles(relativePath, result, foldedPaths);
        continue;
      }
      if (!info.isFile() || isIgnoredFileName(entry.name)) {
        continue;
      }

      let normalized: string;
      try {
        normalized = normalizeSyncPath(relativePath);
      } catch {
        continue;
      }
      if (normalized !== relativePath) {
        continue;
      }
      const foldedPath = normalized.toLowerCase();
      const existingPath = foldedPaths.get(foldedPath);
      if (existingPath !== undefined && existingPath !== normalized) {
        throw internalError(
          `O workspace contém caminhos que colidem sem diferenciar maiúsculas/minúsculas: ` +
            `"${existingPath}" e "${normalized}".`
        );
      }
      foldedPaths.set(foldedPath, normalized);

      const digest = await this.readDigest(relativePath);
      if (digest !== null) {
        result[normalized] = digest;
      }
    }
  }

  private async readDigest(relativePath: string): Promise<Digest | null> {
    const opened = await this.fs.openForRead(relativePath);
    if (opened === null) {
      return null;
    }
    try {
      const hash = await hashHandle(opened.handle);
      const info = await opened.handle.stat();
      return { hash, mtime: epochMillis(info), size: info.size };
    } catch (error) {
      throw internalError('Não foi possível calcular o hash do arquivo.', error);
    } finally {
      await opened.handle.close().catch(() => undefined);
    }
  }

  private async assertBaseHash(relativePath: string, baseHash: string | undefined): Promise<void> {
    if (baseHash === undefined) {
      await this.fs.locateFile(relativePath);
      return;
    }
    const current = await this.readDigest(relativePath);
    if (current !== null && current.hash !== baseHash) {
      throw conflict(current.hash, current.mtime);
    }
  }

  private async stageBody(body: ReadableStream<Uint8Array> | null): Promise<StagedFile> {
    const stagingDirectory = await this.fs.ensureStagingDirectory();
    const temporaryPath = path.join(stagingDirectory, `${randomUUID()}.part`);
    let handle: FileHandle;
    try {
      handle = await open(temporaryPath, 'wx', 0o600);
    } catch (error) {
      throw internalError('Não foi possível criar o arquivo temporário do sync.', error);
    }

    const hash = createHash('sha256');
    let size = 0;
    const reader = body?.getReader() ?? null;
    try {
      if (reader !== null) {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }
          const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
          await writeAll(handle, chunk);
          hash.update(chunk);
          size += chunk.length;
        }
      }
      await handle.close();
      if (reader !== null) {
        reader.releaseLock();
      }
      return { temporaryPath, hash: hash.digest('hex'), size };
    } catch (error) {
      if (reader !== null) {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
      await handle.close().catch(() => undefined);
      await rm(temporaryPath, { force: true }).catch(() => undefined);
      throw internalError('Não foi possível receber o corpo do arquivo.', error);
    }
  }

  private async withPathLock<T>(relativePath: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.pathQueues.get(relativePath) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => gate);
    this.pathQueues.set(relativePath, tail);

    await previous;
    try {
      return await operation();
    } finally {
      release();
      if (this.pathQueues.get(relativePath) === tail) {
        this.pathQueues.delete(relativePath);
      }
    }
  }
}

export function isSha256Hex(value: string): boolean {
  return /^[a-f0-9]{64}$/i.test(value);
}

export function normalizeSha256Hex(value: string): string {
  return value.toLowerCase();
}

export function isSyncTimestamp(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= 8_640_000_000_000_000
  );
}

export function parseMtimeHeader(value: string | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  if (!/^(0|[1-9][0-9]*)$/.test(trimmed)) {
    throw invalidRequest('X-Nebula-Mtime deve ser um timestamp epoch em milissegundos.');
  }
  const parsed = Number(trimmed);
  if (!isSyncTimestamp(parsed)) {
    throw invalidRequest('X-Nebula-Mtime está fora do intervalo permitido.');
  }
  return parsed;
}
