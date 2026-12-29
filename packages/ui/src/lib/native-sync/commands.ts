import type {
  NativeSyncConfig,
  NativeSyncConnectionInfo,
  NativeSyncRequest,
  NativeSyncSummary
} from './types.ts';

export type TauriInvoke = <T>(
  command: string,
  args?: Record<string, unknown>
) => Promise<T>;

async function defaultInvoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(command, args);
}

function buildRequest(workspace: string, config: NativeSyncConfig): NativeSyncRequest {
  return {
    workspace: workspace.trim(),
    serverUrl: config.serverUrl.trim(),
    token: config.token.trim()
  };
}

export interface NativeSyncCommands {
  workspacePath: () => Promise<string>;
  testConnection: (
    workspace: string,
    config: NativeSyncConfig
  ) => Promise<NativeSyncConnectionInfo>;
  preview: (workspace: string, config: NativeSyncConfig) => Promise<NativeSyncSummary>;
  run: (workspace: string, config: NativeSyncConfig) => Promise<NativeSyncSummary>;
}

export function createNativeSyncCommands(invoke: TauriInvoke = defaultInvoke): NativeSyncCommands {
  return {
    workspacePath: () => invoke<string>('desktop_workspace_path'),
    testConnection: (workspace, config) =>
      invoke<NativeSyncConnectionInfo>('native_sync_test_connection', {
        request: buildRequest(workspace, config)
      }),
    preview: (workspace, config) =>
      invoke<NativeSyncSummary>('native_sync_preview', {
        request: buildRequest(workspace, config)
      }),
    run: (workspace, config) =>
      invoke<NativeSyncSummary>('native_sync_run', {
        request: buildRequest(workspace, config)
      })
  };
}

export const nativeSyncCommands = createNativeSyncCommands();
