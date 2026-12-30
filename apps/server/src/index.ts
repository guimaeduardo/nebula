import { existsSync } from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { AdminCredentialStore, adminCredentialPath } from './admin-credentials';
import { createApp } from './app';
import { FileStore } from './file-store';
import { SyncJournal } from './sync-journal';
import { SyncTokenStore, syncTokenStorePath } from './sync-tokens/store';

const DEFAULT_PORT = 8787;
const DEFAULT_HOST = '127.0.0.1';
export const DESKTOP_READY_PREFIX = '@nebula-sidecar-ready ';

interface DesktopAccess {
  accessToken: string;
  allowedOrigins: string[];
}

function resolveDesktopAccess(): DesktopAccess | null {
  const accessToken = process.env.NEBULA_DESKTOP_TOKEN?.trim();
  if (!accessToken) {
    return null;
  }

  const allowedOrigins = (process.env.NEBULA_DESKTOP_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return { accessToken, allowedOrigins };
}

function findRepositoryRoot(startDirectory: string): string | null {
  let current = path.resolve(startDirectory);
  for (;;) {
    if (existsSync(path.join(current, 'pnpm-workspace.yaml'))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

function resolveWorkspaceDirectory(): string {
  const configured = process.env.NEBULA_WORKSPACE?.trim();
  if (configured) {
    return path.resolve(process.cwd(), configured);
  }

  const repositoryRoot = findRepositoryRoot(process.cwd());
  return repositoryRoot === null
    ? path.resolve(process.cwd(), 'workspace')
    : path.join(repositoryRoot, 'workspace');
}

function resolveUiDirectory(): string | undefined {
  const configured = process.env.NEBULA_UI_DIR?.trim();
  if (configured) {
    const directory = path.resolve(process.cwd(), configured);
    if (!existsSync(path.join(directory, 'index.html'))) {
      throw new Error('NEBULA_UI_DIR não contém um build da interface (index.html ausente).');
    }
    return directory;
  }

  const repositoryRoot = findRepositoryRoot(process.cwd());
  if (repositoryRoot === null) {
    return undefined;
  }
  const candidate = path.join(repositoryRoot, 'packages/ui/build');
  return existsSync(path.join(candidate, 'index.html')) ? candidate : undefined;
}

function resolveWorkspaceLabel(workspaceDirectory: string): string {
  const configured = process.env.NEBULA_WORKSPACE_LABEL?.trim();
  if (
    configured &&
    configured.length <= 80 &&
    !configured.includes('/') &&
    !configured.includes('\\') &&
    !configured.includes('\u0000')
  ) {
    return configured;
  }

  const baseName = path.basename(workspaceDirectory);
  return baseName === '' || baseName === path.sep ? 'Workspace' : baseName;
}

function resolveHost(desktopMode: boolean): string {
  if (desktopMode) {
    // O sidecar desktop fala apenas com a WebView local; nunca herda HOST externo.
    return DEFAULT_HOST;
  }
  return process.env.HOST?.trim() || DEFAULT_HOST;
}

function resolvePort(allowEphemeral: boolean): number {
  const rawPort = process.env.PORT;
  if (rawPort === undefined || rawPort === '') {
    return DEFAULT_PORT;
  }

  const parsed = Number(rawPort);
  const minimum = allowEphemeral ? 0 : 1;
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > 65535) {
    const range = allowEphemeral ? '0 e 65535' : '1 e 65535';
    throw new Error(`PORT inválida: "${rawPort}". Use um inteiro entre ${range}.`);
  }
  return parsed;
}

function isLoopbackHost(host: string): boolean {
  return host === '127.0.0.1' || host === '::1' || host === 'localhost';
}

async function main(): Promise<void> {
  const desktopAccess = resolveDesktopAccess();
  const webMode = desktopAccess === null;
  const host = resolveHost(desktopAccess !== null);
  const port = resolvePort(desktopAccess !== null);
  const workspaceDirectory = resolveWorkspaceDirectory();
  const store = await FileStore.create(workspaceDirectory);
  const journal = await SyncJournal.open(store);
  await journal.reconcile();
  const workspaceLabel = resolveWorkspaceLabel(store.workspaceRoot);
  const uiDirectory = webMode ? resolveUiDirectory() : undefined;
  const authToken = webMode ? process.env.NEBULA_AUTH_TOKEN?.trim() || undefined : undefined;
  const syncToken = webMode ? process.env.NEBULA_SYNC_TOKEN?.trim() || undefined : undefined;
  const trustedProxies = (process.env.NEBULA_TRUSTED_PROXIES ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  const adminStore = webMode
    ? await AdminCredentialStore.open(adminCredentialPath(store.workspaceRoot))
    : null;
  if (adminStore?.storeStatus === 'invalid') {
    console.warn(
      '[server] Aviso: admin.json está inválido ou ilegível; sessões locais foram desativadas.'
    );
  }
  const tokenStore = webMode
    ? await SyncTokenStore.open(syncTokenStorePath(store.workspaceRoot))
    : null;
  if (tokenStore !== null && !tokenStore.isAvailable) {
    console.warn(
      '[server] Aviso: o arquivo de tokens de sync está inválido ou ilegível; tokens armazenados foram desativados.'
    );
  }

  const app = createApp({
    store,
    journal,
    mode: webMode ? 'web' : 'desktop',
    workspaceLabel,
    ...(uiDirectory === undefined ? {} : { uiDirectory }),
    ...(authToken === undefined ? {} : { authToken }),
    ...(adminStore === null ? {} : { adminStore }),
    ...(syncToken === undefined ? {} : { syncToken }),
    ...(tokenStore === null ? {} : { tokenStore }),
    ...(trustedProxies.length === 0 ? {} : { trustedProxies }),
    ...(desktopAccess === null
      ? {}
      : {
          accessToken: desktopAccess.accessToken,
          allowedOrigins: desktopAccess.allowedOrigins
        })
  });

  if (
    webMode &&
    !isLoopbackHost(host) &&
    authToken === undefined &&
    adminStore?.storeStatus === 'missing'
  ) {
    console.warn(
      '[server] Aviso: servidor web exposto sem autenticação configurada; conclua a criação da conta administrativa.'
    );
  }

  serve({ fetch: app.fetch, hostname: host, port }, (info) => {
    if (desktopAccess !== null) {
      console.log(`${DESKTOP_READY_PREFIX}${JSON.stringify({ port: info.port })}`);
    }
    console.log(`[server] API em http://${host}:${info.port}`);
    console.log(`[server] Workspace: ${workspaceLabel}`);
    if (uiDirectory !== undefined) {
      console.log('[server] Interface web habilitada.');
    } else if (webMode) {
      console.log('[server] Interface web ausente; servindo somente a API.');
    }
  });
}

main().catch((error: unknown) => {
  console.error('[server] Falha ao iniciar:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
