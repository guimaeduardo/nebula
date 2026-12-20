import { Hono } from 'hono';
import {
  MAX_ATTACHMENT_BYTES,
  type ApiErrorBody,
  type HealthResponse,
  type ListFilesResponse,
  type ReadFileResponse,
  type RenameFileRequest,
  type WriteFileRequest
} from '@nebula/shared';
import { WorkspaceError } from './errors';
import type { FileStore } from './file-store';

export interface AppOptions {
  store: FileStore;
}

export function createApp({ store }: AppOptions): Hono {
  const app = new Hono();

  app.onError((error, context) => {
    const workspaceError =
      error instanceof WorkspaceError
        ? error
        : new WorkspaceError('internal', 'Erro interno no servidor local.', { cause: error });

    if (workspaceError.status >= 500) {
      console.error('[server] erro interno:', workspaceError.cause ?? workspaceError);
    }

    const body: ApiErrorBody = {
      error: {
        code: workspaceError.code,
        message: workspaceError.message
      }
    };
    return context.json(body, workspaceError.status);
  });

  app.get('/api/health', (context) => {
    const body: HealthResponse = {
      status: 'ok',
      workspace: store.workspaceRoot
    };
    return context.json(body);
  });

  app.get('/api/files', async (context) => {
    const directory = context.req.query('path') ?? '';
    const entries = await store.list(directory);
    const body: ListFilesResponse = { entries };
    return context.json(body);
  });

  app.get('/api/file', async (context) => {
    const relativePath = requireFilePath(context.req.query('path'));
    const content = await store.readText(relativePath);
    const body: ReadFileResponse = { content };
    return context.json(body);
  });

  app.put('/api/file', async (context) => {
    const relativePath = requireFilePath(context.req.query('path'));

    let payload: unknown;
    try {
      payload = await context.req.json();
    } catch (error) {
      throw new WorkspaceError('invalid_request', 'O corpo da requisição deve ser um JSON válido.', {
        cause: error
      });
    }

    if (!isWriteFileRequest(payload)) {
      throw new WorkspaceError('invalid_request', 'O campo "content" (string) é obrigatório.');
    }

    await store.writeText(relativePath, payload.content);
    return context.body(null, 204);
  });

  app.patch('/api/file', async (context) => {
    const relativePath = requireFilePath(context.req.query('path'));

    let payload: unknown;
    try {
      payload = await context.req.json();
    } catch (error) {
      throw new WorkspaceError('invalid_request', 'O corpo da requisição deve ser um JSON válido.', {
        cause: error
      });
    }

    if (!isRenameFileRequest(payload)) {
      throw new WorkspaceError('invalid_request', 'O campo "name" (string) é obrigatório.');
    }

    await store.renameFile(relativePath, payload.name);
    return context.body(null, 204);
  });

  app.delete('/api/file', async (context) => {
    const relativePath = requireFilePath(context.req.query('path'));
    await store.deleteFile(relativePath);
    return context.body(null, 204);
  });

  app.get('/api/attachment', async (context) => {
    const relativePath = requireFilePath(context.req.query('path'));
    const { bytes, contentType } = await store.readAttachment(relativePath);
    return context.body(bytes, 200, {
      'Content-Type': contentType,
      'Content-Length': String(bytes.byteLength),
      'Cache-Control': 'no-store'
    });
  });

  app.put('/api/attachment', async (context) => {
    const relativePath = requireFilePath(context.req.query('path'));
    const buffer = await context.req.arrayBuffer();
    if (buffer.byteLength > MAX_ATTACHMENT_BYTES) {
      throw new WorkspaceError(
        'invalid_request',
        'O anexo excede o limite de 10 MiB permitido por ficheiro.'
      );
    }
    await store.writeAttachment(relativePath, new Uint8Array(buffer));
    return context.body(null, 204);
  });

  app.put('/api/directory', async (context) => {
    const relativeDirectory = context.req.query('path');
    if (relativeDirectory === undefined || relativeDirectory === '') {
      throw new WorkspaceError(
        'invalid_path',
        'Informe o parâmetro "path" com o caminho relativo do diretório.'
      );
    }
    await store.ensureDirectory(relativeDirectory);
    return context.body(null, 204);
  });

  app.notFound((context) => {
    const body: ApiErrorBody = {
      error: {
        code: 'not_found',
        message: 'Rota não encontrada.'
      }
    };
    return context.json(body, 404);
  });

  return app;
}

function requireFilePath(value: string | undefined): string {
  if (value === undefined || value === '') {
    throw new WorkspaceError(
      'invalid_path',
      'Informe o parâmetro "path" com o caminho relativo do arquivo.'
    );
  }
  return value;
}

function isWriteFileRequest(value: unknown): value is WriteFileRequest {
  return (
    typeof value === 'object' &&
    value !== null &&
    'content' in value &&
    typeof (value as { content?: unknown }).content === 'string'
  );
}

function isRenameFileRequest(value: unknown): value is RenameFileRequest {
  return (
    typeof value === 'object' &&
    value !== null &&
    'name' in value &&
    typeof (value as { name?: unknown }).name === 'string'
  );
}
