import type { ApiErrorBody, CreateSyncTokenResponse } from '@nebula/shared';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { digestSecret, hasValidWebAuthorization } from '../auth';
import { resolveClientKey } from '../client-key';
import { WorkspaceError } from '../errors';
import { RATE_LIMIT_RULES, type RateLimiter } from '../rate-limit';
import { SyncTokenStoreError, type SyncTokenStore } from './store';

const CREATE_BODY_LIMIT = 4096;
const TOKEN_ID_PATTERN = /^[a-f0-9]{32}$/;

export interface SyncTokenAdminAppOptions {
  /** NEBULA_AUTH_TOKEN: única credencial administrativa aceita nestas rotas. */
  adminToken?: string;
  store: SyncTokenStore;
  staticTokenConfigured: boolean;
  rateLimiter: RateLimiter;
  trustedProxies?: readonly string[];
}

function errorBody(code: string, message: string): ApiErrorBody {
  return { error: { code: code as ApiErrorBody['error']['code'], message } };
}

function rateLimited(context: Context, retryAfterSeconds: number): Response {
  context.header('Retry-After', String(retryAfterSeconds));
  return context.json(
    errorBody('rate_limited', 'Muitas tentativas. Aguarde antes de tentar novamente.'),
    429
  );
}

function hasSameOrigin(context: Context): boolean {
  const origin = context.req.header('Origin');
  if (origin === undefined || origin === '') {
    return true;
  }
  try {
    // Atrás de um proxy que termina TLS, o servidor vê http:// enquanto o
    // navegador envia Origin https://. O host precisa coincidir; o esquema não.
    return new URL(origin).host.toLowerCase() === new URL(context.req.url).host.toLowerCase();
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mapStoreError(error: unknown): never {
  if (error instanceof SyncTokenStoreError) {
    if (error.code === 'invalid_request') {
      throw new WorkspaceError('invalid_request', error.message);
    }
    if (error.code === 'not_found') {
      throw new WorkspaceError('not_found', error.message);
    }
    if (error.code === 'conflict') {
      throw new WorkspaceError('conflict', error.message);
    }
    throw new WorkspaceError('unavailable', error.message);
  }
  throw error;
}

/**
 * Rotas administrativas montadas em /api/sync/tokens, antes do app de sync.
 * Sem NEBULA_AUTH_TOKEN elas falham fechadas (403) e nunca aceitam um token
 * de sync como credencial administrativa.
 */
export function createSyncTokenAdminApp(options: SyncTokenAdminAppOptions): Hono {
  const app = new Hono();
  const adminToken = options.adminToken?.trim() ?? '';
  const adminFingerprint = adminToken.length > 0
    ? digestSecret(adminToken).toString('hex')
    : '';
  const trustedProxies = options.trustedProxies ?? [];

  app.use('*', async (context, next) => {
    if (adminToken.length === 0) {
      return context.json(
        errorBody(
          'forbidden',
          'A gestão de tokens exige NEBULA_AUTH_TOKEN configurado no servidor.'
        ),
        403
      );
    }

    const clientKey = resolveClientKey(context, trustedProxies);
    const failureKey = `admin-auth-failure:${clientKey}`;
    const blocked = options.rateLimiter.peek(failureKey, RATE_LIMIT_RULES.adminAuthFailure);
    if (!blocked.allowed) {
      return rateLimited(context, blocked.retryAfterSeconds);
    }

    if (!hasValidWebAuthorization(context.req.header('Authorization'), adminToken)) {
      options.rateLimiter.consume(failureKey, RATE_LIMIT_RULES.adminAuthFailure);
      context.header('WWW-Authenticate', 'Basic realm="Nebula Admin", charset="UTF-8"');
      return context.json(
        errorBody('unauthorized', 'Credenciais administrativas ausentes ou inválidas.'),
        401
      );
    }

    const requestLimit = options.rateLimiter.consume(
      `admin-request:${adminFingerprint}`,
      RATE_LIMIT_RULES.adminRequest
    );
    if (!requestLimit.allowed) {
      return rateLimited(context, requestLimit.retryAfterSeconds);
    }

    if (context.req.method !== 'GET' && context.req.method !== 'HEAD') {
      if (!hasSameOrigin(context)) {
        return context.json(
          errorBody('forbidden', 'Origem não permitida para alterar tokens de sync.'),
          403
        );
      }
      const mutationLimit = options.rateLimiter.consume(
        `admin-mutation:${adminFingerprint}`,
        RATE_LIMIT_RULES.adminMutation
      );
      if (!mutationLimit.allowed) {
        return rateLimited(context, mutationLimit.retryAfterSeconds);
      }
    }

    await next();
  });

  app.get('/', (context) => {
    try {
      return context.json({
        tokens: options.store.list(),
        staticTokenConfigured: options.staticTokenConfigured
      });
    } catch (error) {
      mapStoreError(error);
    }
  });

  app.post(
    '/',
    bodyLimit({
      maxSize: CREATE_BODY_LIMIT,
      onError: () => {
        throw new WorkspaceError(
          'payload_too_large',
          'O corpo da criação de token excede o limite permitido.'
        );
      }
    }),
    async (context) => {
      if (!(context.req.header('Content-Type') ?? '').toLowerCase().startsWith('application/json')) {
        throw new WorkspaceError('invalid_request', 'Envie a criação como application/json.');
      }
      let payload: unknown;
      try {
        payload = await context.req.json();
      } catch {
        throw new WorkspaceError('invalid_request', 'O corpo deve ser um JSON válido.');
      }
      if (!isRecord(payload) || typeof payload.label !== 'string') {
        throw new WorkspaceError('invalid_request', 'O campo "label" (string) é obrigatório.');
      }
      if (
        payload.expiresAt !== undefined &&
        payload.expiresAt !== null &&
        typeof payload.expiresAt !== 'string'
      ) {
        throw new WorkspaceError(
          'invalid_request',
          'O campo opcional "expiresAt" deve ser uma data ISO 8601.'
        );
      }
      try {
        const created = await options.store.create({
          label: payload.label,
          ...(typeof payload.expiresAt === 'string' ? { expiresAt: payload.expiresAt } : {})
        });
        const body: CreateSyncTokenResponse = {
          token: created.token,
          syncToken: created.syncToken
        };
        context.header('Cache-Control', 'no-store');
        return context.json(body, 201);
      } catch (error) {
        mapStoreError(error);
      }
    }
  );

  app.delete('/:id', async (context) => {
    const id = context.req.param('id');
    if (!TOKEN_ID_PATTERN.test(id)) {
      throw new WorkspaceError('invalid_request', 'Identificador de token inválido.');
    }
    try {
      const revoked = await options.store.revoke(id);
      if (!revoked) {
        throw new WorkspaceError('not_found', 'Token de sync não encontrado.');
      }
      return context.body(null, 204);
    } catch (error) {
      mapStoreError(error);
    }
  });

  return app;
}
