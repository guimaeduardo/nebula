import path from 'node:path';
import { strToU8, unzipSync, zipSync } from 'fflate';
import {
  BACKUP_ARCHIVE_LIMITS,
  BACKUP_FORMAT,
  BACKUP_MANIFEST_FILE,
  BACKUP_VERSION,
  BACKUP_WORKSPACE_PREFIX,
  backupFileName,
  isBackupImportMode,
  isSupportedExtension,
  type BackupImportMode,
  type BackupImportSummary
} from '@nebula/shared';
import { WorkspaceError } from './errors';
import type { BackupTextFile, FileStore } from './file-store';
import { normalizeRelativePath } from './paths';
import type { SyncJournal } from './sync-journal';

const MANIFEST_MAX_BYTES = 64 * 1024;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function invalidArchive(message: string, cause?: unknown): WorkspaceError {
  return new WorkspaceError('invalid_request', message, cause === undefined ? undefined : { cause });
}

function decodeUtf8(bytes: Uint8Array, label: string): string {
  try {
    return utf8Decoder.decode(bytes);
  } catch (error) {
    throw invalidArchive(`O backup contém texto inválido em "${label}".`, error);
  }
}

function backupWorkspacePath(entryName: string): string {
  if (!entryName.startsWith(BACKUP_WORKSPACE_PREFIX)) {
    throw invalidArchive('O backup contém uma entrada fora da pasta "workspace/".');
  }
  const raw = entryName.slice(BACKUP_WORKSPACE_PREFIX.length);
  if (raw.length === 0) {
    throw invalidArchive('O backup contém um caminho vazio.');
  }
  let normalized: string;
  try {
    normalized = normalizeRelativePath(raw);
  } catch (error) {
    throw invalidArchive(
      'O backup contém um caminho inválido ou potencialmente fora do workspace.',
      error
    );
  }
  if (normalized !== raw || normalized.split('/').some((segment) => segment.startsWith('.'))) {
    throw invalidArchive('O backup contém caminhos ocultos ou não normalizados.');
  }
  if (!isSupportedExtension(path.posix.basename(normalized))) {
    throw invalidArchive('O backup contém arquivos que não são .md ou .json.');
  }
  return normalized;
}

/**
 * Valida e descomprime um backup Nebula em memória.
 * Rejeita zip-slip, entradas inesperadas, duplicados e limites excessivos.
 */
export function parseWorkspaceBackupArchive(archive: Uint8Array): BackupTextFile[] {
  if (archive.byteLength === 0) {
    throw invalidArchive('O arquivo de backup está vazio.');
  }
  if (archive.byteLength > BACKUP_ARCHIVE_LIMITS.maxArchiveBytes) {
    throw new WorkspaceError(
      'payload_too_large',
      'O backup excede o tamanho máximo permitido (128 MiB).'
    );
  }

  let validationError: WorkspaceError | null = null;
  let entryCount = 0;
  let declaredTotal = 0;
  const seenNames = new Set<string>();

  let unzipped: Record<string, Uint8Array>;
  try {
    unzipped = unzipSync(archive, {
      filter(file) {
        entryCount += 1;
        if (entryCount > BACKUP_ARCHIVE_LIMITS.maxEntries) {
          validationError ??= new WorkspaceError(
            'payload_too_large',
            'O backup contém entradas demais.'
          );
          return false;
        }
        if (validationError !== null) {
          return false;
        }
        try {
          // Registos de diretório não são usados: os diretórios são criados na escrita.
          if (file.name.endsWith('/')) {
            return false;
          }
          if (seenNames.has(file.name)) {
            throw invalidArchive('O backup contém entradas duplicadas.');
          }
          seenNames.add(file.name);

          if (file.name === BACKUP_MANIFEST_FILE) {
            if (file.originalSize > MANIFEST_MAX_BYTES) {
              throw invalidArchive('O manifesto do backup é inválido.');
            }
            declaredTotal += file.originalSize;
            if (declaredTotal > BACKUP_ARCHIVE_LIMITS.maxTotalUncompressedBytes) {
              throw new WorkspaceError(
                'payload_too_large',
                'O conteúdo descomprimido do backup excede o limite permitido.'
              );
            }
            return true;
          }

          backupWorkspacePath(file.name);
          if (file.originalSize > BACKUP_ARCHIVE_LIMITS.maxFileBytes) {
            throw new WorkspaceError(
              'payload_too_large',
              'O backup contém arquivos acima de 5 MiB.'
            );
          }
          declaredTotal += file.originalSize;
          if (declaredTotal > BACKUP_ARCHIVE_LIMITS.maxTotalUncompressedBytes) {
            throw new WorkspaceError(
              'payload_too_large',
              'O conteúdo descomprimido do backup excede o limite permitido.'
            );
          }
          return true;
        } catch (error) {
          validationError =
            error instanceof WorkspaceError
              ? error
              : invalidArchive('O backup contém uma entrada inválida.', error);
          return false;
        }
      }
    });
  } catch (error) {
    if (validationError !== null) {
      throw validationError;
    }
    throw invalidArchive('O arquivo não contém um ZIP de backup válido.', error);
  }
  if (validationError !== null) {
    throw validationError;
  }

  const manifestBytes = unzipped[BACKUP_MANIFEST_FILE];
  if (manifestBytes === undefined) {
    throw invalidArchive('O backup não contém o manifesto nebula-backup.json.');
  }

  let manifest: unknown;
  try {
    manifest = JSON.parse(decodeUtf8(manifestBytes, BACKUP_MANIFEST_FILE)) as unknown;
  } catch (error) {
    if (error instanceof WorkspaceError) {
      throw error;
    }
    throw invalidArchive('O manifesto do backup não contém JSON válido.', error);
  }
  if (
    typeof manifest !== 'object' ||
    manifest === null ||
    Array.isArray(manifest) ||
    (manifest as { format?: unknown }).format !== BACKUP_FORMAT ||
    (manifest as { version?: unknown }).version !== BACKUP_VERSION
  ) {
    throw invalidArchive('O manifesto não corresponde a um backup Nebula suportado.');
  }

  const files: BackupTextFile[] = [];
  let actualTotal = 0;
  for (const [name, bytes] of Object.entries(unzipped)) {
    if (name === BACKUP_MANIFEST_FILE) {
      continue;
    }
    const relativePath = backupWorkspacePath(name);
    if (bytes.byteLength > BACKUP_ARCHIVE_LIMITS.maxFileBytes) {
      throw new WorkspaceError('payload_too_large', 'O backup contém arquivos acima de 5 MiB.');
    }
    actualTotal += bytes.byteLength;
    if (actualTotal > BACKUP_ARCHIVE_LIMITS.maxTotalUncompressedBytes) {
      throw new WorkspaceError(
        'payload_too_large',
        'O conteúdo descomprimido do backup excede o limite permitido.'
      );
    }
    files.push({ path: relativePath, content: decodeUtf8(bytes, relativePath) });
  }

  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** Gera o ZIP em memória sob o lock do journal para obter um snapshot consistente. */
export async function createWorkspaceBackup(
  store: FileStore,
  journal: SyncJournal
): Promise<{ bytes: Uint8Array<ArrayBuffer>; fileName: string }> {
  return journal.snapshot(async () => {
    const files = await store.readBackupFiles();
    if (
      files.length > BACKUP_ARCHIVE_LIMITS.maxEntries ||
      files.reduce((total, file) => total + Buffer.byteLength(file.content, 'utf8'), 0) >
        BACKUP_ARCHIVE_LIMITS.maxTotalUncompressedBytes
    ) {
      throw new WorkspaceError(
        'payload_too_large',
        'O workspace excede os limites de exportação de backup.'
      );
    }

    const entries: Record<string, Uint8Array> = {};
    entries[BACKUP_MANIFEST_FILE] = strToU8(
      `${JSON.stringify(
        {
          format: BACKUP_FORMAT,
          version: BACKUP_VERSION,
          createdAt: new Date().toISOString(),
          fileCount: files.length
        },
        null,
        2
      )}\n`
    );
    for (const file of files) {
      entries[`${BACKUP_WORKSPACE_PREFIX}${file.path}`] = strToU8(file.content);
    }

    const compressed = zipSync(entries, { level: 6 });
    if (compressed.byteLength > BACKUP_ARCHIVE_LIMITS.maxArchiveBytes) {
      throw new WorkspaceError(
        'payload_too_large',
        'O backup gerado excede o tamanho máximo permitido (128 MiB).'
      );
    }
    const bytes = new Uint8Array(compressed.byteLength);
    bytes.set(compressed);
    return { bytes, fileName: backupFileName() };
  });
}

/**
 * Aplica um backup validado. Em `replace`, remove apenas `.md`/`.json` geridos
 * que não existam no ZIP; anexos e metadados `.nebula` permanecem intactos.
 */
export async function restoreWorkspaceBackup(
  store: FileStore,
  journal: SyncJournal,
  archive: Uint8Array,
  mode: BackupImportMode
): Promise<BackupImportSummary> {
  if (!isBackupImportMode(mode)) {
    throw invalidArchive('Modo de importação de backup inválido.');
  }
  const files = parseWorkspaceBackupArchive(archive);
  const incoming = new Map(files.map((file) => [file.path, file.content]));

  return journal.mutateAndReconcile(async (mutation) => {
    const existingFiles = await store.readBackupFiles();
    const before = new Map(existingFiles.map((file) => [file.path, file.content]));
    const removedPaths =
      mode === 'replace'
        ? existingFiles.map((file) => file.path).filter((filePath) => !incoming.has(filePath))
        : [];

    let filesAdded = 0;
    let filesUpdated = 0;
    const touchedPaths = new Set<string>([...removedPaths, ...incoming.keys()]);

    try {
      for (const filePath of removedPaths) {
        await mutation.deleteFile(filePath);
      }
      for (const file of files) {
        const previous = before.get(file.path);
        if (previous === undefined) {
          filesAdded += 1;
        } else if (previous !== file.content) {
          filesUpdated += 1;
        }
        await mutation.writeText(file.path, file.content);
      }
    } catch (error) {
      // Rollback best-effort: o backup já foi validado, mas uma falha de I/O
      // (permissões, disco cheio) não deve deixar o workspace meio substituído.
      for (const filePath of touchedPaths) {
        const previous = before.get(filePath);
        try {
          if (previous === undefined) {
            await mutation.deleteFile(filePath);
          } else {
            await mutation.writeText(filePath, previous);
          }
        } catch {
          // Preserva o erro original; o próximo arranque reconcilia o índice.
        }
      }
      if (error instanceof WorkspaceError) {
        throw error;
      }
      throw new WorkspaceError('internal', 'Não foi possível aplicar o backup no workspace.', {
        cause: error
      });
    }

    return {
      mode,
      filesAdded,
      filesUpdated,
      filesRemoved: removedPaths.length,
      totalFiles: files.length
    };
  });
}
