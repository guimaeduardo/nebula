import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { FileStore } from './file-store';

const DEFAULT_PORT = 8787;
const HOST = '127.0.0.1';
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

function resolveWorkspaceDirectory(): string {
  const configured = process.env.NEBULA_WORKSPACE?.trim();
  if (configured) {
    return path.resolve(process.cwd(), configured);
  }

  const sourceDirectory = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(sourceDirectory, '../../..', 'workspace');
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

async function main(): Promise<void> {
  const desktopAccess = resolveDesktopAccess();
  const port = resolvePort(desktopAccess !== null);
  const workspaceDirectory = resolveWorkspaceDirectory();
  const store = await FileStore.create(workspaceDirectory);
  const app = createApp({
    store,
    ...(desktopAccess === null
      ? {}
      : {
          accessToken: desktopAccess.accessToken,
          allowedOrigins: desktopAccess.allowedOrigins
        })
  });

  serve({ fetch: app.fetch, hostname: HOST, port }, (info) => {
    if (desktopAccess !== null) {
      console.log(`${DESKTOP_READY_PREFIX}${JSON.stringify({ port: info.port })}`);
    }
    console.log(`[server] API local em http://${HOST}:${info.port}`);
    console.log(`[server] Workspace: ${store.workspaceRoot}`);
  });
}

main().catch((error: unknown) => {
  console.error('[server] Falha ao iniciar:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
