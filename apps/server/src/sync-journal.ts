import { createHash, randomBytes } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  SERVER_METADATA_DIRECTORY,
  SYNC_MANIFEST_SCHEMA_VERSION,
  type SyncManifestFile,
  type SyncManifestResponse,
  type SyncTombstone
} from '@nebula/shared';
import { WorkspaceError, isErrnoException } from './errors';
import type { FileStore } from './file-store';
import { normalizeSyncPath } from './native-sync/path-policy';
import { TombstoneStore, type SyncTombstoneRecord } from './native-sync/tombstones';
import { WorkspaceFs } from './native-sync/workspace-fs';
import { isSyncableWorkspacePath, normalizeRelativePath } from './paths';

export const DEFAULT_MAX_TOMBSTONES = 1000;
export const DEFAULT_TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

const STATE_SCHEMA_VERSION = 1;
const STATE_FILE_NAME = 'sync.json';
const SHA256_PATTERN = /^[a-f0-9]{64}$/;

export interface SyncJournalOptions {
  maxTombstones?: number;
  tombstoneTtlMs?: number;
  now?: () => Date;
  /** Store de tombstones do sync nativo compartilhado com o serviço de sync. */
  tombstoneStore?: TombstoneStore;
}

export interface SyncJournalMutation {
  writeText(relativePath: string, content: string): Promise<void>;
  writeAttachment(relativePath: string, bytes: Uint8Array): Promise<void>;
  deleteFile(relativePath: string): Promise<void>;
}

interface SyncFileRecord extends SyncManifestFile {
  /** Revisão da última alteração observada deste arquivo. */
  revision: number;
}

interface StoredTombstone extends SyncTombstone {}

interface SyncState {
  schemaVersion: typeof STATE_SCHEMA_VERSION;
  revision: number;
  /** Maior revisão de tombstone já descartado; cursores abaixo dela exigem reset. */
  tombstoneFloor: number;
  files: SyncFileRecord[];
  tombstones: StoredTombstone[];
}

interface DiskFile extends SyncManifestFile {}

function emptyState(): SyncState {
  return {
    schemaVersion: STATE_SCHEMA_VERSION,
    revision: 0,
    tombstoneFloor: 0,
    files: [],
    tombstones: []
  };
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function epochMillis(now: Date): number {
  return Math.max(0, Math.floor(now.getTime()));
}

function isNativeSyncPath(relativePath: string): boolean {
  try {
    return normalizeSyncPath(relativePath) === relativePath;
  } catch {
    return false;
  }
}

function comparePaths(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function foldPath(value: string): string {
  return value.toLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isStoredPath(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  try {
    return normalizeRelativePath(value) === value && isSyncableWorkspacePath(value);
  } catch {
    return false;
  }
}

function parseStoredState(value: unknown): SyncState | null {
  if (!isRecord(value) || value.schemaVersion !== STATE_SCHEMA_VERSION) {
    return null;
  }
  if (
    !isNonNegativeInteger(value.revision) ||
    !isNonNegativeInteger(value.tombstoneFloor) ||
    value.tombstoneFloor > value.revision ||
    !Array.isArray(value.files) ||
    !Array.isArray(value.tombstones)
  ) {
    return null;
  }

  const files: SyncFileRecord[] = [];
  const filePaths = new Set<string>();
  const foldedPaths = new Set<string>();
  for (const raw of value.files) {
    if (
      !isRecord(raw) ||
      !isStoredPath(raw.path) ||
      filePaths.has(raw.path) ||
      foldedPaths.has(foldPath(raw.path)) ||
      typeof raw.sha256 !== 'string' ||
      !SHA256_PATTERN.test(raw.sha256) ||
      !isNonNegativeInteger(raw.size) ||
      typeof raw.mtime !== 'string' ||
      Number.isNaN(Date.parse(raw.mtime)) ||
      !isNonNegativeInteger(raw.revision) ||
      raw.revision > value.revision
    ) {
      return null;
    }
    filePaths.add(raw.path);
    foldedPaths.add(foldPath(raw.path));
    files.push({
      path: raw.path,
      sha256: raw.sha256,
      size: raw.size,
      mtime: raw.mtime,
      revision: raw.revision
    });
  }

  const tombstones: StoredTombstone[] = [];
  const tombstonePaths = new Set<string>();
  for (const raw of value.tombstones) {
    if (
      !isRecord(raw) ||
      !isStoredPath(raw.path) ||
      tombstonePaths.has(raw.path) ||
      foldedPaths.has(foldPath(raw.path)) ||
      typeof raw.deletedAt !== 'string' ||
      Number.isNaN(Date.parse(raw.deletedAt)) ||
      !isNonNegativeInteger(raw.revision) ||
      raw.revision > value.revision
    ) {
      return null;
    }
    tombstonePaths.add(raw.path);
    foldedPaths.add(foldPath(raw.path));
    tombstones.push({
      path: raw.path,
      deletedAt: raw.deletedAt,
      revision: raw.revision
    });
  }

  return {
    schemaVersion: STATE_SCHEMA_VERSION,
    revision: value.revision,
    tombstoneFloor: value.tombstoneFloor,
    files: files.sort((a, b) => comparePaths(a.path, b.path)),
    tombstones
  };
}

/**
 * Índice de sincronização do workspace. O estado em `.nebula/sync.json` é
 * derivado dos arquivos reais e pode ser reconstruído; ele não é fonte de verdade.
 */
export class SyncJournal {
  private queue: Promise<void> = Promise.resolve();
  private state: SyncState = emptyState();
  private readonly metadataDirectory: string;
  private readonly statePath: string;
  private readonly maxTombstones: number;
  private readonly tombstoneTtlMs: number;
  private readonly now: () => Date;
  readonly syncTombstones: TombstoneStore;

  private constructor(
    private readonly store: FileStore,
    options: SyncJournalOptions
  ) {
    const maxTombstones = options.maxTombstones ?? DEFAULT_MAX_TOMBSTONES;
    const tombstoneTtlMs = options.tombstoneTtlMs ?? DEFAULT_TOMBSTONE_TTL_MS;
    if (!Number.isSafeInteger(maxTombstones) || maxTombstones < 0) {
      throw new RangeError('maxTombstones deve ser um inteiro não negativo.');
    }
    if (!Number.isSafeInteger(tombstoneTtlMs) || tombstoneTtlMs < 0) {
      throw new RangeError('tombstoneTtlMs deve ser um inteiro não negativo.');
    }
    this.maxTombstones = maxTombstones;
    this.tombstoneTtlMs = tombstoneTtlMs;
    this.now = options.now ?? (() => new Date());
    this.syncTombstones =
      options.tombstoneStore ??
      new TombstoneStore(WorkspaceFs.fromRoot(store.workspaceRoot));
    this.metadataDirectory = path.join(store.workspaceRoot, SERVER_METADATA_DIRECTORY);
    this.statePath = path.join(this.metadataDirectory, STATE_FILE_NAME);
  }

  static async open(store: FileStore, options: SyncJournalOptions = {}): Promise<SyncJournal> {
    const journal = new SyncJournal(store, options);
    await journal.ensureMetadataDirectory();
    await journal.load();
    if (journal.prune(journal.now())) {
      await journal.persist();
    }
    return journal;
  }

  /** Serializa mutações, reconciliações e gravações do índice neste processo. */
  reconcile(): Promise<void> {
    return this.exclusive(async () => {
      await this.reconcileLocked();
    });
  }

  /** Executa uma leitura multiarquivo consistente sob a mesma fila das mutações. */
  snapshot<T>(operation: () => Promise<T>): Promise<T> {
    return this.exclusive(operation);
  }

  /**
   * Executa uma operação multiarquivo (ex.: restauro de backup) e reconcilia
   * o índice de sincronização antes de libertar a fila.
   */
  mutateAndReconcile<T>(operation: (mutation: SyncJournalMutation) => Promise<T>): Promise<T> {
    return this.exclusive(async () => {
      const mutation: SyncJournalMutation = {
        writeText: (relativePath, content) => this.writeFileWithTombstone(relativePath, content),
        writeAttachment: (relativePath, bytes) =>
          this.writeAttachmentWithTombstone(relativePath, bytes),
        deleteFile: (relativePath) => this.deleteFileWithTombstone(relativePath)
      };
      const result = await operation(mutation);
      await this.reconcileLocked();
      return result;
    });
  }

  writeText(relativePath: string, content: string): Promise<void> {
    return this.exclusive(async () => {
      await this.writeFileWithTombstone(relativePath, content);
      await this.recordPresent(relativePath);
    });
  }

  writeAttachment(relativePath: string, bytes: Uint8Array): Promise<void> {
    return this.exclusive(async () => {
      await this.writeAttachmentWithTombstone(relativePath, bytes);
      await this.recordPresent(relativePath);
    });
  }

  renameFile(relativePath: string, newName: string): Promise<void> {
    const slash = relativePath.lastIndexOf('/');
    const targetPath = slash === -1 ? newName : `${relativePath.slice(0, slash)}/${newName}`;
    return this.exclusive(async () => {
      await this.syncTombstones.withPathLocks([relativePath, targetPath], async () => {
        const caseOnlyRename = foldPath(targetPath) === foldPath(relativePath);
        let sourceTombstone: SyncTombstoneRecord | null = null;
        let recordedSource = false;
        if (targetPath !== relativePath && !caseOnlyRename && isNativeSyncPath(relativePath)) {
          sourceTombstone = await this.syncTombstones.set(relativePath, epochMillis(this.now()));
          recordedSource = true;
        }

        try {
          await this.store.renameFile(relativePath, newName);
        } catch (error) {
          if (recordedSource) {
            await this.syncTombstones.restore(relativePath, sourceTombstone).catch(() => undefined);
          }
          throw error;
        }

        if (targetPath === relativePath) {
          if (isNativeSyncPath(relativePath)) {
            await this.syncTombstones.remove(relativePath);
          }
          return;
        }

        if (isNativeSyncPath(targetPath)) {
          await this.syncTombstones.remove(targetPath);
        }
        if (caseOnlyRename && isNativeSyncPath(relativePath)) {
          await this.syncTombstones.remove(relativePath);
        }

        const disk = await this.readDiskFile(targetPath);
        const now = this.now();
        const revision = this.nextRevision();

        this.state.files = this.state.files.filter(
          (file) => foldPath(file.path) !== foldPath(relativePath)
        );
        this.removeTombstones([relativePath, targetPath]);
        if (!caseOnlyRename) {
          this.state.tombstones.push({
            path: relativePath,
            deletedAt: now.toISOString(),
            revision
          });
        }
        if (disk !== null) {
          this.state.files.push({ ...disk, revision });
          this.state.files.sort((a, b) => comparePaths(a.path, b.path));
        }
        this.prune(now);
        await this.persist();
      });
    });
  }

  deleteFile(relativePath: string): Promise<void> {
    return this.exclusive(async () => {
      await this.deleteFileWithTombstone(relativePath);
      const now = this.now();
      const revision = this.nextRevision();

      this.state.files = this.state.files.filter(
        (file) => foldPath(file.path) !== foldPath(relativePath)
      );
      this.replaceTombstone(relativePath, now.toISOString(), revision);
      this.prune(now);
      await this.persist();
    });
  }

  deleteProject(slug: string): Promise<void> {
    return this.exclusive(async () => {
      // Captura arquivos criados fora da API antes de removê-los do índice.
      await this.reconcileLocked();
      const prefix = `projetos/${slug}/`;
      const removed = this.state.files.filter((file) => file.path.startsWith(prefix));
      const removedPaths = removed.map((file) => file.path);

      await this.syncTombstones.withPathLocks(removedPaths, async () => {
        const now = this.now();
        const deletedAt = now.toISOString();
        const previous = await this.syncTombstones.setMany(
          removedPaths
            .filter((relativePath) => isNativeSyncPath(relativePath))
            .map((relativePath) => ({ path: relativePath, deletedAt: epochMillis(now) }))
        );
        try {
          await this.store.deleteProject(slug);
        } catch (error) {
          await this.syncTombstones.restoreMany(previous).catch(() => undefined);
          throw error;
        }

        if (removed.length === 0) {
          return;
        }

        const revision = this.nextRevision();
        const removedSet = new Set(removedPaths);
        this.state.files = this.state.files.filter((file) => !removedSet.has(file.path));
        for (const file of removed) {
          this.replaceTombstone(file.path, deletedAt, revision);
        }
        this.prune(now);
        await this.persist();
      });
    });
  }

  getManifest(since?: number): Promise<SyncManifestResponse> {
    return this.exclusive(async () => {
      await this.reconcileLocked();
      const state = this.state;
      const full = since === undefined || since > state.revision || since < state.tombstoneFloor;
      const resetRequired = since !== undefined && full;
      const currentPaths = new Set(state.files.map((file) => foldPath(file.path)));

      const files = (full ? state.files : state.files.filter((file) => file.revision > since)).map(
        ({ path: filePath, sha256: hash, size, mtime }) => ({
          path: filePath,
          sha256: hash,
          size,
          mtime
        })
      );
      const tombstones = state.tombstones
        .filter(
          (tombstone) =>
            !currentPaths.has(foldPath(tombstone.path)) &&
            (full || tombstone.revision > since)
        )
        .sort((a, b) => a.revision - b.revision || comparePaths(a.path, b.path))
        .map((tombstone) => ({ ...tombstone }));

      return {
        schemaVersion: SYNC_MANIFEST_SCHEMA_VERSION,
        revision: state.revision,
        resetRequired,
        files,
        tombstones
      };
    });
  }

  private async writeFileWithTombstone(relativePath: string, content: string): Promise<void> {
    await this.syncTombstones.withPathLock(relativePath, async () => {
      await this.store.writeText(relativePath, content);
      if (isNativeSyncPath(relativePath)) {
        await this.syncTombstones.remove(relativePath);
      }
    });
  }

  private async writeAttachmentWithTombstone(
    relativePath: string,
    bytes: Uint8Array
  ): Promise<void> {
    await this.syncTombstones.withPathLock(relativePath, async () => {
      await this.store.writeAttachment(relativePath, bytes);
      if (isNativeSyncPath(relativePath)) {
        await this.syncTombstones.remove(relativePath);
      }
    });
  }

  private async deleteFileWithTombstone(relativePath: string): Promise<void> {
    if (!isNativeSyncPath(relativePath)) {
      await this.store.deleteFile(relativePath);
      return;
    }
    await this.syncTombstones.withPathLock(relativePath, async () => {
      const previous = await this.syncTombstones.set(relativePath, epochMillis(this.now()));
      try {
        await this.store.deleteFile(relativePath);
      } catch (error) {
        await this.syncTombstones.restore(relativePath, previous).catch(() => undefined);
        throw error;
      }
    });
  }

  private exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation, operation);
    this.queue = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  private async ensureMetadataDirectory(): Promise<void> {
    try {
      const info = await lstat(this.metadataDirectory);
      if (!info.isDirectory() || info.isSymbolicLink()) {
        throw new WorkspaceError('internal', 'O diretório de metadados do workspace não é válido.');
      }
      return;
    } catch (error) {
      if (!(isErrnoException(error) && error.code === 'ENOENT')) {
        if (error instanceof WorkspaceError) {
          throw error;
        }
        throw new WorkspaceError('internal', 'Não foi possível acessar os metadados do workspace.', {
          cause: error
        });
      }
    }

    try {
      await mkdir(this.metadataDirectory, { mode: 0o700 });
    } catch (error) {
      if (!(isErrnoException(error) && error.code === 'EEXIST')) {
        throw new WorkspaceError('internal', 'Não foi possível preparar os metadados do workspace.', {
          cause: error
        });
      }
    }

    try {
      const info = await lstat(this.metadataDirectory);
      if (!info.isDirectory() || info.isSymbolicLink()) {
        throw new WorkspaceError('internal', 'O diretório de metadados do workspace não é válido.');
      }
    } catch (error) {
      if (error instanceof WorkspaceError) {
        throw error;
      }
      throw new WorkspaceError('internal', 'Não foi possível preparar os metadados do workspace.', {
        cause: error
      });
    }
  }

  private async load(): Promise<void> {
    let raw: string;
    try {
      raw = await readFile(this.statePath, 'utf8');
    } catch (error) {
      if (isErrnoException(error) && error.code === 'ENOENT') {
        return;
      }
      throw new WorkspaceError('internal', 'Não foi possível ler os metadados de sincronização.', {
        cause: error
      });
    }

    try {
      const parsed = parseStoredState(JSON.parse(raw) as unknown);
      if (parsed === null) {
        throw new Error('Formato inválido.');
      }
      this.state = parsed;
    } catch (error) {
      console.warn('[server] Metadados de sincronização inválidos; o índice será reconstruído.');
      this.state = emptyState();
      // Não propaga o erro de parse: o índice é derivado e será recriado.
      void error;
    }
  }

  private async persist(): Promise<void> {
    const temporaryPath = path.join(
      this.metadataDirectory,
      `.${STATE_FILE_NAME}.${randomBytes(6).toString('hex')}.tmp`
    );
    const serialized = `${JSON.stringify(this.state, null, 2)}\n`;
    try {
      await writeFile(temporaryPath, serialized, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
      await rename(temporaryPath, this.statePath);
    } catch (error) {
      await unlink(temporaryPath).catch(() => undefined);
      throw new WorkspaceError('internal', 'Não foi possível salvar os metadados de sincronização.', {
        cause: error
      });
    }
  }

  private nextRevision(): number {
    this.state.revision += 1;
    return this.state.revision;
  }

  private removeTombstones(paths: readonly string[]): void {
    const removed = new Set(paths.map(foldPath));
    this.state.tombstones = this.state.tombstones.filter(
      (tombstone) => !removed.has(foldPath(tombstone.path))
    );
  }

  private replaceTombstone(relativePath: string, deletedAt: string, revision: number): void {
    this.removeTombstones([relativePath]);
    this.state.tombstones.push({ path: relativePath, deletedAt, revision });
  }

  private prune(now: Date): boolean {
    const cutoff = now.getTime() - this.tombstoneTtlMs;
    const kept: StoredTombstone[] = [];
    let floor = this.state.tombstoneFloor;

    for (const tombstone of this.state.tombstones) {
      if (Date.parse(tombstone.deletedAt) < cutoff) {
        floor = Math.max(floor, tombstone.revision);
      } else {
        kept.push(tombstone);
      }
    }

    kept.sort((a, b) => a.revision - b.revision || comparePaths(a.path, b.path));
    while (kept.length > this.maxTombstones) {
      const removed = kept.shift();
      if (removed !== undefined) {
        floor = Math.max(floor, removed.revision);
      }
    }

    const changed = floor !== this.state.tombstoneFloor || kept.length !== this.state.tombstones.length;
    this.state.tombstoneFloor = floor;
    this.state.tombstones = kept;
    return changed;
  }

  private async recordPresent(relativePath: string): Promise<void> {
    const disk = await this.readDiskFile(relativePath);
    if (disk === null) {
      return;
    }
    const now = this.now();
    const revision = this.nextRevision();
    this.state.files = this.state.files.filter(
      (file) => foldPath(file.path) !== foldPath(relativePath)
    );
    this.state.files.push({ ...disk, revision });
    this.state.files.sort((a, b) => comparePaths(a.path, b.path));
    this.removeTombstones([relativePath]);
    this.prune(now);
    await this.persist();
  }

  private async readDiskFile(relativePath: string): Promise<DiskFile | null> {
    const absolutePath = path.join(this.store.workspaceRoot, ...relativePath.split('/'));
    try {
      const before = await lstat(absolutePath);
      if (!before.isFile() || before.isSymbolicLink()) {
        return null;
      }
      const bytes = await readFile(absolutePath);
      const after = await lstat(absolutePath);
      if (!after.isFile() || after.isSymbolicLink()) {
        return null;
      }
      return {
        path: relativePath,
        sha256: sha256(bytes),
        size: bytes.byteLength,
        mtime: after.mtime.toISOString()
      };
    } catch (error) {
      if (isErrnoException(error) && error.code === 'ENOENT') {
        return null;
      }
      throw new WorkspaceError('internal', 'Não foi possível indexar o arquivo do workspace.', {
        cause: error
      });
    }
  }

  private async reconcileLocked(): Promise<void> {
    const diskFiles = await this.scanWorkspace();
    const diskByPath = new Map(diskFiles.map((file) => [file.path, file]));
    const currentByPath = new Map(this.state.files.map((file) => [file.path, file]));
    const now = this.now();
    const nextFiles: SyncFileRecord[] = [];
    const changed: DiskFile[] = [];
    const deleted: SyncFileRecord[] = [];

    for (const disk of diskFiles) {
      const current = currentByPath.get(disk.path);
      if (
        current !== undefined &&
        current.sha256 === disk.sha256 &&
        current.size === disk.size &&
        current.mtime === disk.mtime
      ) {
        nextFiles.push(current);
      } else {
        changed.push(disk);
      }
    }
    for (const current of this.state.files) {
      if (!diskByPath.has(current.path)) {
        deleted.push(current);
      }
    }

    const hasFileChanges = changed.length > 0 || deleted.length > 0;
    const revision = hasFileChanges ? this.nextRevision() : this.state.revision;
    for (const disk of changed) {
      nextFiles.push({ ...disk, revision });
    }
    nextFiles.sort((a, b) => comparePaths(a.path, b.path));
    this.state.files = nextFiles;

    const presentPaths = new Set(nextFiles.map((file) => foldPath(file.path)));
    let dirty = hasFileChanges;
    const retainedTombstones = this.state.tombstones.filter((tombstone) => {
      if (!presentPaths.has(foldPath(tombstone.path))) {
        return true;
      }
      dirty = true;
      return false;
    });
    this.state.tombstones = retainedTombstones;
    const deletedAt = now.toISOString();
    for (const file of deleted) {
      if (!presentPaths.has(foldPath(file.path))) {
        this.replaceTombstone(file.path, deletedAt, revision);
      }
    }

    if (this.prune(now)) {
      dirty = true;
    }
    if (dirty) {
      await this.persist();
    }
  }

  private async scanWorkspace(): Promise<DiskFile[]> {
    const files: DiskFile[] = [];
    await this.walkWorkspace('', files);
    return files;
  }

  private async walkWorkspace(relativeDirectory: string, result: DiskFile[]): Promise<void> {
    const absoluteDirectory =
      relativeDirectory === ''
        ? this.store.workspaceRoot
        : path.join(this.store.workspaceRoot, ...relativeDirectory.split('/'));

    let entries;
    try {
      entries = await readdir(absoluteDirectory, { withFileTypes: true });
    } catch (error) {
      if (isErrnoException(error) && error.code === 'ENOENT') {
        return;
      }
      throw new WorkspaceError('internal', 'Não foi possível examinar o workspace.', {
        cause: error
      });
    }

    const seenNames = new Map<string, string>();
    for (const entry of entries) {
      const foldedName = foldPath(entry.name);
      const existingName = seenNames.get(foldedName);
      if (existingName !== undefined && existingName !== entry.name) {
        const first = relativeDirectory === '' ? existingName : `${relativeDirectory}/${existingName}`;
        const second = relativeDirectory === '' ? entry.name : `${relativeDirectory}/${entry.name}`;
        throw new WorkspaceError(
          'internal',
          `O workspace contém caminhos que colidem sem diferenciar maiúsculas/minúsculas: "${first}" e "${second}".`
        );
      }
      seenNames.set(foldedName, entry.name);

      if (entry.name === SERVER_METADATA_DIRECTORY) {
        continue;
      }
      const relativePath = relativeDirectory === '' ? entry.name : `${relativeDirectory}/${entry.name}`;
      const absolutePath = path.join(absoluteDirectory, entry.name);

      let info;
      try {
        info = await lstat(absolutePath);
      } catch (error) {
        if (isErrnoException(error) && error.code === 'ENOENT') {
          continue;
        }
        throw new WorkspaceError('internal', 'Não foi possível examinar o workspace.', {
          cause: error
        });
      }
      if (info.isSymbolicLink()) {
        continue;
      }
      if (info.isDirectory()) {
        await this.walkWorkspace(relativePath, result);
        continue;
      }
      if (!info.isFile() || !isSyncableWorkspacePath(relativePath)) {
        continue;
      }

      const disk = await this.readDiskFile(relativePath);
      if (disk !== null) {
        result.push(disk);
      }
    }
  }
}
