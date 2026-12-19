import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { FileStore } from './file-store';

const DEFAULT_PORT = 8787;
const HOST = '127.0.0.1';

function resolveWorkspaceDirectory(): string {
  const configured = process.env.NEBULA_WORKSPACE?.trim();
  if (configured) {
    return path.resolve(process.cwd(), configured);
  }

  const sourceDirectory = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(sourceDirectory, '../../..', 'workspace');
}

function resolvePort(): number {
  const rawPort = process.env.PORT;
  if (rawPort === undefined || rawPort === '') {
    return DEFAULT_PORT;
  }

  const parsed = Number(rawPort);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`PORT inválida: "${rawPort}". Use um inteiro entre 1 e 65535.`);
  }
  return parsed;
}

async function main(): Promise<void> {
  const port = resolvePort();
  const workspaceDirectory = resolveWorkspaceDirectory();
  const store = await FileStore.create(workspaceDirectory);
  const app = createApp({ store });

  serve({ fetch: app.fetch, hostname: HOST, port }, (info) => {
    console.log(`[server] API local em http://${HOST}:${info.port}`);
    console.log(`[server] Workspace: ${store.workspaceRoot}`);
  });
}

main().catch((error: unknown) => {
  console.error('[server] Falha ao iniciar:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
