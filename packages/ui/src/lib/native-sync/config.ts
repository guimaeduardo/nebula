import type { NativeSyncConfig } from './types.ts';

const CONFIG_VERSION = 1;
const KEY_PREFIX = 'nebula.native-sync.v1:';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

interface StoredConfig {
  version: typeof CONFIG_VERSION;
  serverUrl: string;
  token: string;
}

export function emptyNativeSyncConfig(): NativeSyncConfig {
  return { serverUrl: '', token: '' };
}

export function isNativeSyncConfigured(config: NativeSyncConfig): boolean {
  return config.serverUrl.trim().length > 0 && config.token.trim().length > 0;
}

export function nativeSyncStorageKey(workspacePath: string): string {
  return `${KEY_PREFIX}${encodeURIComponent(workspacePath)}`;
}

export function parseNativeSyncConfig(raw: string | null): NativeSyncConfig {
  if (raw === null) {
    return emptyNativeSyncConfig();
  }
  try {
    const value = JSON.parse(raw) as unknown;
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return emptyNativeSyncConfig();
    }
    const record = value as Record<string, unknown>;
    if (
      record.version !== CONFIG_VERSION ||
      typeof record.serverUrl !== 'string' ||
      typeof record.token !== 'string'
    ) {
      return emptyNativeSyncConfig();
    }
    return {
      serverUrl: record.serverUrl.trim(),
      token: record.token.trim()
    };
  } catch {
    return emptyNativeSyncConfig();
  }
}

export function loadNativeSyncConfig(
  storage: StorageLike,
  workspacePath: string
): NativeSyncConfig {
  try {
    return parseNativeSyncConfig(storage.getItem(nativeSyncStorageKey(workspacePath)));
  } catch {
    return emptyNativeSyncConfig();
  }
}

export function saveNativeSyncConfig(
  storage: StorageLike,
  workspacePath: string,
  config: NativeSyncConfig
): boolean {
  const value: StoredConfig = {
    version: CONFIG_VERSION,
    serverUrl: config.serverUrl.trim(),
    token: config.token.trim()
  };
  try {
    storage.setItem(nativeSyncStorageKey(workspacePath), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
