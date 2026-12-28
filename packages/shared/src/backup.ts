/** Formato e limites do backup ZIP do workspace Nebula. */
export const BACKUP_FORMAT = 'nebula-workspace-backup';
export const BACKUP_VERSION = 1;
export const BACKUP_MANIFEST_FILE = 'nebula-backup.json';
export const BACKUP_WORKSPACE_PREFIX = 'workspace/';

export const BACKUP_ARCHIVE_LIMITS = {
  /** Tamanho máximo do ZIP recebido pelo servidor. */
  maxArchiveBytes: 128 * 1024 * 1024,
  /** Tamanho máximo de cada arquivo .md/.json dentro do backup. */
  maxFileBytes: 5 * 1024 * 1024,
  /** Soma máxima dos ficheiros descomprimidos. */
  maxTotalUncompressedBytes: 256 * 1024 * 1024,
  maxEntries: 20_000
} as const;

export const BACKUP_IMPORT_MODES = ['merge', 'replace'] as const;
export type BackupImportMode = (typeof BACKUP_IMPORT_MODES)[number];

export function isBackupImportMode(value: unknown): value is BackupImportMode {
  return typeof value === 'string' && (BACKUP_IMPORT_MODES as readonly string[]).includes(value);
}

export interface BackupImportSummary {
  mode: BackupImportMode;
  filesAdded: number;
  filesUpdated: number;
  filesRemoved: number;
  totalFiles: number;
}

/** Nome canónico `nebula-backup-YYYY-MM-DD.zip` usando a data local. */
export function backupFileName(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `nebula-backup-${year}-${month}-${day}.zip`;
}
