export interface NativeSyncConfig {
  serverUrl: string;
  token: string;
}

export interface NativeSyncRequest extends NativeSyncConfig {
  workspace: string;
}

export interface NativeSyncConnectionInfo {
  ok: boolean;
  manifestVersion: number;
  generatedAt: string;
  files: number;
  tombstones: number;
  latencyMs: number;
}

export interface NativeSyncConflict {
  originalPath: string;
  conflictPath: string;
}

export interface NativeSyncIssue {
  path: string | null;
  code: string;
  message: string;
}

export interface NativeSyncSummary {
  dryRun: boolean;
  uploaded: number;
  downloaded: number;
  deletedLocal: number;
  deletedRemote: number;
  skipped: number;
  conflicts: NativeSyncConflict[];
  errors: NativeSyncIssue[];
  durationMs: number;
}

export type NativeSyncErrorKind =
  | 'unauthorized'
  | 'unavailable'
  | 'locked'
  | 'state'
  | 'network'
  | 'config'
  | 'unknown';
