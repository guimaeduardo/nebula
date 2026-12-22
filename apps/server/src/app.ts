import { timingSafeEqual } from 'node:crypto';
import { Hono, type Context } from 'hono';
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
  /** Modo desktop: exige `Authorization: Bearer <token>` em todas as rotas /api. */
  accessToken?: string;
  /** Origens de navegador permitidas no modo desktop (ex.: tauri://localhost). */
  allowedOrigins?: readonly string[];
}

const CORS_ALLOW_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
const CORS_ALLOW_HEADERS = 'Authorization, Content-Type, Accept';

function hasValidBearerToken(header: string | undefined, expectedToken: string): boolean {
  if (header === undefined || !header.startsWith('Bearer ')) {
    return false;
  }
  const supplied = Buffer.from(header.slice('Bearer '.length), 'utf8');
  const expected = Buffer.from(expectedToken, 'utf8');
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function setAllowedOriginHeaders(context: Context, origin: string | undefined): void {
  if (origin === undefined) {
    return;
  }
  context.header('Access-Control-Allow-Origin', origin);
  context.header('Vary', 'Origin');
}

export function createApp({ store, accessToken, allowedOrigins = [] }: AppOptions): Hono {
  const app = new Hono();
  const desktopToken = accessToken?.trim() ?? '';
  const desktopMode = desktopToken.length > 0;
  const allowedOriginSet = new Set(allowedOrigins.map((origin) => origin.trim()).filter(Boolean));

  app.onError((error, context) => {
    const workspaceError =
      error instanceof WorkspaceError
        ? error
        : new WorkspaceError('internal', 'Erro interno no servidor local.', { cause: error });

    if (workspaceError.status >= 500) {
      console.error('[server] erro interno:', workspaceError.cause ?? workspaceError);
    }

    if (desktopMode) {
      const origin = context.req.header('Origin');
      if (origin === undefined || allowedOriginSet.has(origin)) {
        setAllowedOriginHeaders(context, origin);
      }
    }

    const body: ApiErrorBody = {
      error: {
        code: workspaceError.code,
        message: workspaceError.message
      }
    };
    return context.json(body, workspaceError.status);
  });

  if (desktopMode) {
    app.use('/api/*', async (context, next) => {
      const origin = context.req.header('Origin');
      const originAllowed = origin === undefined || allowedOriginSet.has(origin);
      if (origin !== undefined && allowedOriginSet.has(origin)) {
        setAllowedOriginHeaders(context, origin);
      }

      if (!originAllowed) {
        const body: ApiErrorBody = {
          error: {
            code: 'invalid_request',
            message: 'Origem não permitida para acesso à API local.'
          }
        };
        return context.json(body, 403);
      }

      if (context.req.method === 'OPTIONS') {
        context.header('Access-Control-Allow-Methods', CORS_ALLOW_METHODS);
        context.header('Access-Control-Allow-Headers', CORS_ALLOW_HEADERS);
        context.header('Access-Control-Max-Age', '600');
        return context.body(null, 204);
      }

      if (!hasValidBearerToken(context.req.header('Authorization'), desktopToken)) {
        context.header('WWW-Authenticate', 'Bearer');
        const body: ApiErrorBody = {
          error: {
            code: 'unavailable',
            message: 'Acesso não autorizado à API local do Nebula.'
          }
        };
        return context.json(body, 401);
      }

      await next();
    });
  }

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

  app.delete('/api/project', async (context) => {
    const slug = context.req.query('slug');
    if (slug === undefined || slug === '') {
      throw new WorkspaceError(
        'invalid_path',
        'Informe o parâmetro "slug" do setor que será excluído.'
      );
    }
    await store.deleteProject(slug);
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
        'O anexo excede o limite de 10 MiB permitido por arquivo.'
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
