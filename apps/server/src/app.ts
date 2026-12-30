import path from 'node:path';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import {
  BACKUP_ARCHIVE_LIMITS,
  MAX_ATTACHMENT_BYTES,
  MAX_TEXT_FILE_BYTES,
  isBackupImportMode,
  type ApiErrorBody,
  type HealthResponse,
  type ListFilesResponse,
  type ReadFileResponse,
  type RenameFileRequest,
  type ServerMode,
  type WriteFileRequest
} from '@nebula/shared';
import { AdminCredentialStore } from './admin-credentials';
import { hasValidBearerToken } from './auth';
import { createAuthApp } from './auth/routes';
import { AuthService } from './auth-service';
import { createWorkspaceBackup, restoreWorkspaceBackup } from './backup';
import { resolveClientKey } from './client-key';
import { WorkspaceError } from './errors';
import type { FileStore } from './file-store';
import { hasAllowedOrigin } from './http-security';
import { createNativeSyncApp } from './native-sync/routes';
import { RATE_LIMIT_RULES, RateLimiter } from './rate-limit';
import { createStaticUiHandler } from './static-ui';
import type { SyncJournal } from './sync-journal';
import { createSyncTokenAdminApp } from './sync-tokens/routes';
import type { SyncTokenStore } from './sync-tokens/store';

const MAX_TEXT_REQUEST_BYTES = 16 * 1024 * 1024;
const MAX_RENAME_REQUEST_BYTES = 16 * 1024;
const CORS_ALLOW_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
const CORS_ALLOW_HEADERS = 'Authorization, Content-Type, Accept';

export interface AppOptions {
  store: FileStore;
  journal: SyncJournal;
  mode?: ServerMode;
  /** Nome exibível do workspace nas respostas públicas. */
  workspaceLabel?: string;
  /** Diretório do build estático da SPA; ausente em modo somente API/desktop. */
  uiDirectory?: string;
  /** Modo desktop: exige `Authorization: Bearer <token>` em todas as rotas /api. */
  accessToken?: string;
  /** Origens de navegador permitidas no modo desktop (ex.: tauri://localhost). */
  allowedOrigins?: readonly string[];
  /** Override opcional (NEBULA_AUTH_TOKEN) aceito como Bearer em automação/recuperação. */
  authToken?: string;
  /** Credenciais administrativas persistentes; ausente usa um store vazio em memória. */
  adminStore?: AdminCredentialStore;
  /** Token estático legado do sync nativo; continua aceito junto aos hashes. */
  syncToken?: string;
  /** Store de tokens com hash; ausente desabilita apenas os tokens armazenados. */
  tokenStore?: SyncTokenStore;
  /** Limitador compartilhado entre admin e sync (injetável em testes). */
  rateLimiter?: RateLimiter;
  /** Proxies confiáveis para resolver o IP usado no rate limiting. */
  trustedProxies?: readonly string[];
  now?: () => number;
}

function setAllowedOriginHeaders(context: Context, origin: string | undefined): void {
  if (origin === undefined) {
    return;
  }
  context.header('Access-Control-Allow-Origin', origin);
  context.header('Vary', 'Origin');
}

function limitBody(maxSize: number, message: string) {
  return bodyLimit({
    maxSize,
    onError: () => {
      throw new WorkspaceError('payload_too_large', message);
    }
  });
}

function resolvePublicWorkspaceLabel(configured: string | undefined, root: string): string {
  const candidate = configured?.trim();
  if (
    candidate !== undefined &&
    candidate.length > 0 &&
    candidate.length <= 80 &&
    !candidate.includes('/') &&
    !candidate.includes('\\') &&
    !candidate.includes('\u0000')
  ) {
    return candidate;
  }
  const baseName = path.basename(root);
  return baseName === '' || baseName === path.sep ? 'Workspace' : baseName;
}

export function createApp({
  store,
  journal,
  mode,
  workspaceLabel,
  uiDirectory,
  accessToken,
  allowedOrigins = [],
  authToken,
  adminStore,
  syncToken,
  tokenStore,
  rateLimiter,
  trustedProxies = [],
  now
}: AppOptions): Hono {
  const app = new Hono();
  const limiter = rateLimiter ?? new RateLimiter(now);
  const desktopToken = accessToken?.trim() ?? '';
  const desktopMode = desktopToken.length > 0;
  const serverMode: ServerMode = mode ?? (desktopMode ? 'desktop' : 'web');
  const auth = new AuthService({
    store: adminStore ?? AdminCredentialStore.inMemory(now),
    ...(authToken === undefined ? {} : { overrideToken: authToken }),
    ...(now === undefined ? {} : { now })
  });
  const publicWorkspaceLabel = resolvePublicWorkspaceLabel(workspaceLabel, store.workspaceRoot);
  const allowedOriginSet = new Set(allowedOrigins.map((origin) => origin.trim()).filter(Boolean));

  app.use('/api/*', async (context, next) => {
    await next();
    if (!context.res.headers.has('Cache-Control')) {
      context.header('Cache-Control', 'no-store');
    }
  });

  app.onError((error, context) => {
    const workspaceError =
      error instanceof WorkspaceError
        ? error
        : new WorkspaceError('internal', 'Erro interno no servidor local.', { cause: error });

    if (workspaceError.status >= 500 && workspaceError.code !== 'unavailable') {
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

      const clientKey = resolveClientKey(context);
      const failureKey = `desktop-auth-failure:${clientKey}`;
      const blocked = limiter.peek(failureKey, RATE_LIMIT_RULES.adminAuthFailure);
      if (!blocked.allowed) {
        context.header('Retry-After', String(blocked.retryAfterSeconds));
        const body: ApiErrorBody = {
          error: { code: 'rate_limited', message: 'Muitas tentativas. Aguarde para tentar novamente.' }
        };
        return context.json(body, 429);
      }
      if (!hasValidBearerToken(context.req.header('Authorization'), desktopToken)) {
        limiter.consume(failureKey, RATE_LIMIT_RULES.adminAuthFailure);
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
  } else {
    app.use('/api/*', async (context, next) => {
      const path = context.req.path;
      if (
        path === '/api/health' ||
        path === '/api/auth' ||
        path.startsWith('/api/auth/') ||
        path === '/api/sync' ||
        path.startsWith('/api/sync/')
      ) {
        await next();
        return;
      }
      const mutation = !['GET', 'HEAD', 'OPTIONS'].includes(context.req.method);
      if (mutation && !hasAllowedOrigin(context, trustedProxies)) {
        const body: ApiErrorBody = {
          error: { code: 'forbidden', message: 'Origem não permitida para alterar o workspace.' }
        };
        return context.json(body, 403);
      }
      const clientKey = resolveClientKey(context, trustedProxies);
      const failureKey = `admin-auth-failure:${clientKey}`;
      const blocked = limiter.peek(failureKey, RATE_LIMIT_RULES.adminAuthFailure);
      if (!blocked.allowed) {
        context.header('Retry-After', String(blocked.retryAfterSeconds));
        const body: ApiErrorBody = {
          error: { code: 'rate_limited', message: 'Muitas tentativas. Aguarde para tentar novamente.' }
        };
        return context.json(body, 429);
      }
      if (auth.authenticate(context) === null) {
        limiter.consume(failureKey, RATE_LIMIT_RULES.adminAuthFailure);
        const body: ApiErrorBody = {
          error: {
            code: 'unauthorized',
            message: 'Sessão administrativa ausente ou inválida. Entre para continuar.'
          }
        };
        return context.json(body, 401);
      }
      await next();
    });
  }

  if (!desktopMode) {
    app.route(
      '/api/auth',
      createAuthApp({ auth, rateLimiter: limiter, trustedProxies })
    );
  }

  app.get('/api/health', (context) => {
    const body: HealthResponse = {
      status: 'ok',
      mode: serverMode,
      workspaceLabel: publicWorkspaceLabel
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

  app.put(
    '/api/file',
    limitBody(MAX_TEXT_REQUEST_BYTES, 'O conteúdo excede o limite permitido para arquivos de texto.'),
    async (context) => {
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
      if (Buffer.byteLength(payload.content, 'utf8') > MAX_TEXT_FILE_BYTES) {
        throw new WorkspaceError(
          'payload_too_large',
          'O conteúdo excede o limite de 5 MiB permitido por arquivo de texto.'
        );
      }

      await journal.writeText(relativePath, payload.content);
      return context.body(null, 204);
    }
  );

  app.patch(
    '/api/file',
    limitBody(MAX_RENAME_REQUEST_BYTES, 'O corpo da renomeação excede o limite permitido.'),
    async (context) => {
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

      await journal.renameFile(relativePath, payload.name);
      return context.body(null, 204);
    }
  );

  app.delete('/api/file', async (context) => {
    const relativePath = requireFilePath(context.req.query('path'));
    await journal.deleteFile(relativePath);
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
    await journal.deleteProject(slug);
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

  app.put(
    '/api/attachment',
    limitBody(MAX_ATTACHMENT_BYTES, 'O anexo excede o limite de 10 MiB permitido por arquivo.'),
    async (context) => {
      const relativePath = requireFilePath(context.req.query('path'));
      const buffer = await context.req.arrayBuffer();
      if (buffer.byteLength === 0) {
        throw new WorkspaceError('invalid_request', 'O anexo enviado está vazio.');
      }
      if (buffer.byteLength > MAX_ATTACHMENT_BYTES) {
        throw new WorkspaceError(
          'payload_too_large',
          'O anexo excede o limite de 10 MiB permitido por arquivo.'
        );
      }
      await journal.writeAttachment(relativePath, new Uint8Array(buffer));
      return context.body(null, 204);
    }
  );

  app.get('/api/backup/export', async (context) => {
    const { bytes, fileName } = await createWorkspaceBackup(store, journal);
    return context.body(bytes, 200, {
      'Content-Type': 'application/zip',
      'Content-Length': String(bytes.byteLength),
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'no-store'
    });
  });

  app.post(
    '/api/backup/import',
    limitBody(
      BACKUP_ARCHIVE_LIMITS.maxArchiveBytes,
      'O backup excede o tamanho máximo permitido (128 MiB).'
    ),
    async (context) => {
      const mode = context.req.query('mode');
      if (!isBackupImportMode(mode)) {
        throw new WorkspaceError(
          'invalid_request',
          'Informe o modo de importação "merge" ou "replace".'
        );
      }
      const buffer = await context.req.arrayBuffer();
      if (buffer.byteLength === 0) {
        throw new WorkspaceError('invalid_request', 'O arquivo de backup está vazio.');
      }
      const summary = await restoreWorkspaceBackup(
        store,
        journal,
        new Uint8Array(buffer),
        mode
      );
      return context.json(summary);
    }
  );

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

  if (!desktopMode) {
    if (tokenStore !== undefined) {
      app.route(
        '/api/sync/tokens',
        createSyncTokenAdminApp({
          auth,
          store: tokenStore,
          staticTokenConfigured: (syncToken?.trim() ?? '').length > 0,
          rateLimiter: limiter,
          trustedProxies
        })
      );
    }
    app.route(
      '/api/sync',
      createNativeSyncApp({
        workspaceRoot: store.workspaceRoot,
        tombstones: journal.syncTombstones,
        ...(syncToken === undefined ? {} : { staticToken: syncToken }),
        ...(tokenStore === undefined ? {} : { tokenStore }),
        rateLimiter: limiter,
        trustedProxies,
        ...(now === undefined ? {} : { now })
      })
    );
  }

  app.get('/api/journal/manifest', async (context) => {
    const rawSince = context.req.query('since');
    let since: number | undefined;
    if (rawSince !== undefined) {
      if (!/^(0|[1-9][0-9]*)$/.test(rawSince)) {
        throw new WorkspaceError(
          'invalid_request',
          'O parâmetro "since" deve ser uma revisão inteira não negativa.'
        );
      }
      const parsed = Number(rawSince);
      if (!Number.isSafeInteger(parsed)) {
        throw new WorkspaceError(
          'invalid_request',
          'O parâmetro "since" deve ser uma revisão inteira não negativa.'
        );
      }
      since = parsed;
    }
    const manifest = await journal.getManifest(since);
    return context.json(manifest);
  });

  if (uiDirectory !== undefined) {
    const staticUi = createStaticUiHandler(uiDirectory);
    if (staticUi !== null) {
      app.on(['GET', 'HEAD'], '/', staticUi);
      app.on(['GET', 'HEAD'], '*', staticUi);
    }
  }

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
