import type { ApiErrorBody } from '@nebula/shared';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { resolveClientKey } from '../client-key';
import { WorkspaceError } from '../errors';
import { hasAllowedOrigin } from '../http-security';
import { RATE_LIMIT_RULES, type RateLimiter } from '../rate-limit';
import type { AuthService } from '../auth-service';

const AUTH_BODY_LIMIT = 4096;

export interface AuthAppOptions {
  auth: AuthService;
  rateLimiter: RateLimiter;
  trustedProxies?: readonly string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertOrigin(context: Context, trustedProxies: readonly string[]): void {
  if (!hasAllowedOrigin(context, trustedProxies)) {
    throw new WorkspaceError('forbidden', 'Origem não permitida para autenticação.');
  }
}

async function readCredentials(context: Context): Promise<{ username: string; password: string }> {
  if (!(context.req.header('Content-Type') ?? '').toLowerCase().startsWith('application/json')) {
    throw new WorkspaceError('invalid_request', 'Envie as credenciais como application/json.');
  }
  let payload: unknown;
  try {
    payload = await context.req.json();
  } catch {
    throw new WorkspaceError('invalid_request', 'O corpo deve ser um JSON válido.');
  }
  if (
    !isRecord(payload) ||
    typeof payload.username !== 'string' ||
    typeof payload.password !== 'string'
  ) {
    throw new WorkspaceError(
      'invalid_request',
      'Os campos "username" e "password" (strings) são obrigatórios.'
    );
  }
  return { username: payload.username, password: payload.password };
}

function rateLimited(context: Context, retryAfterSeconds: number): Response {
  context.header('Retry-After', String(retryAfterSeconds));
  const body: ApiErrorBody = {
    error: { code: 'rate_limited', message: 'Muitas tentativas. Aguarde antes de tentar novamente.' }
  };
  return context.json(body, 429);
}

export function createAuthApp(options: AuthAppOptions): Hono {
  const app = new Hono();
  const trustedProxies = options.trustedProxies ?? [];
  const limiter = options.rateLimiter;
  const bodyLimitMiddleware = bodyLimit({
    maxSize: AUTH_BODY_LIMIT,
    onError: () => {
      throw new WorkspaceError('payload_too_large', 'O corpo da autenticação excede o limite.');
    }
  });

  app.get('/status', (context) => context.json(options.auth.status(context)));

  app.post('/setup', bodyLimitMiddleware, async (context) => {
    assertOrigin(context, trustedProxies);
    const clientKey = resolveClientKey(context, trustedProxies);
    const failureKey = `auth-setup-failure:${clientKey}`;
    const blocked = limiter.peek(failureKey, RATE_LIMIT_RULES.adminAuthFailure);
    if (!blocked.allowed) {
      return rateLimited(context, blocked.retryAfterSeconds);
    }
    const credentials = await readCredentials(context);
    try {
      const response = await options.auth.setup(context, credentials.username, credentials.password);
      return context.json(response, 201);
    } catch (error) {
      if (error instanceof WorkspaceError && (error.status === 401 || error.status === 403)) {
        limiter.consume(failureKey, RATE_LIMIT_RULES.adminAuthFailure);
      }
      throw error;
    }
  });

  app.post('/login', bodyLimitMiddleware, async (context) => {
    assertOrigin(context, trustedProxies);
    const clientKey = resolveClientKey(context, trustedProxies);
    const failureKey = `auth-login-failure:${clientKey}`;
    const blocked = limiter.peek(failureKey, RATE_LIMIT_RULES.adminAuthFailure);
    if (!blocked.allowed) {
      return rateLimited(context, blocked.retryAfterSeconds);
    }
    const credentials = await readCredentials(context);
    try {
      const response = options.auth.login(context, credentials.username, credentials.password);
      return context.json(response);
    } catch (error) {
      if (error instanceof WorkspaceError && error.status === 401) {
        limiter.consume(failureKey, RATE_LIMIT_RULES.adminAuthFailure);
      }
      throw error;
    }
  });

  app.post('/logout', bodyLimitMiddleware, (context) => {
    assertOrigin(context, trustedProxies);
    options.auth.logout(context);
    return context.body(null, 204);
  });

  return app;
}
