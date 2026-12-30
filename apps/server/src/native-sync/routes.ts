import { Readable } from 'node:stream';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { resolveClientKey } from '../client-key';
import { RATE_LIMIT_RULES, RateLimiter } from '../rate-limit';
import { SyncTokenAuthenticator } from '../sync-tokens/authenticator';
import type { SyncTokenStore } from '../sync-tokens/store';
import { NativeSyncError, invalidRequest } from './errors';
import {
  NativeSyncService,
  isSha256Hex,
  isSyncTimestamp,
  normalizeSha256Hex,
  parseMtimeHeader
} from './service';
import { TombstoneStore } from './tombstones';
import { WorkspaceFs } from './workspace-fs';

const DELETE_BODY_LIMIT = 16 * 1024;

export interface NativeSyncAppOptions {
  workspaceRoot: string;
  /** Store compartilhado com o journal web; ausente cria uma instância própria. */
  tombstones?: TombstoneStore;
  /** NEBULA_SYNC_TOKEN legado; validado em conjunto com os tokens com hash. */
  staticToken?: string;
  tokenStore?: SyncTokenStore;
  rateLimiter?: RateLimiter;
  trustedProxies?: readonly string[];
  now?: () => number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createNativeSyncApp(options: NativeSyncAppOptions): Hono {
  const app = new Hono();
  const now = options.now ?? Date.now;
  const limiter = options.rateLimiter ?? new RateLimiter(now);
  const authenticator = new SyncTokenAuthenticator(options.staticToken, options.tokenStore ?? null);
  const trustedProxies = options.trustedProxies ?? [];
  const fs = WorkspaceFs.fromRoot(options.workspaceRoot);
  const tombstones = options.tombstones ?? new TombstoneStore(fs);
  const service = new NativeSyncService(fs, tombstones, now);

  app.use('*', async (context, next) => {
    const nowMs = now();
    const clientKey = resolveClientKey(context, trustedProxies);
    const failureKey = `sync-auth-failure:${clientKey}`;
    const blocked = limiter.peek(failureKey, RATE_LIMIT_RULES.syncAuthFailure);
    if (!blocked.allowed) {
      context.header('Retry-After', String(blocked.retryAfterSeconds));
      return context.json(
        { error: 'rate_limited', message: 'Muitas tentativas de sync. Aguarde antes de tentar novamente.' },
        429
      );
    }

    if (!authenticator.hasAnyActiveToken(nowMs)) {
      return context.json(
        {
          error: 'sync_disabled',
          message: 'O sync nativo está desabilitado neste servidor.'
        },
        503
      );
    }

    const match = authenticator.authenticate(
      context.req.header('Authorization'),
      context.req.header('X-Nebula-Token'),
      nowMs
    );
    if (match === null) {
      limiter.consume(failureKey, RATE_LIMIT_RULES.syncAuthFailure);
      context.header('WWW-Authenticate', 'Bearer');
      return context.json(
        { error: 'unauthorized', message: 'Token de sync ausente ou inválido.' },
        401
      );
    }

    const requestLimit = limiter.consume(
      `sync-request:${match.fingerprint}`,
      RATE_LIMIT_RULES.syncRequest
    );
    if (!requestLimit.allowed) {
      context.header('Retry-After', String(requestLimit.retryAfterSeconds));
      return context.json(
        { error: 'rate_limited', message: 'Limite de requisições de sync atingido. Aguarde e tente novamente.' },
        429
      );
    }

    if (match.kind === 'stored' && match.id !== null) {
      options.tokenStore?.recordUsage(match.id, nowMs);
    }
    await next();
  });

  app.get('/manifest', async (context) => {
    return context.json(await service.manifest());
  });

  app.get('/file', async (context) => {
    const download = await service.openFile(context.req.query('path') ?? '');
    const stream = download.handle.createReadStream({ autoClose: true, start: 0 });
    try {
      const body = Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>;
      return context.body(body, 200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(download.size),
        'X-Nebula-Hash': download.hash,
        'X-Nebula-Mtime': String(download.mtime),
        'Cache-Control': 'no-store'
      });
    } catch (error) {
      stream.destroy();
      await download.handle.close().catch(() => undefined);
      throw error;
    }
  });

  app.put('/file', async (context) => {
    const rawBaseHash = context.req.header('X-Nebula-Base-Hash');
    let baseHash: string | undefined;
    if (rawBaseHash !== undefined) {
      const candidate = rawBaseHash.trim();
      if (!isSha256Hex(candidate)) {
        throw invalidRequest('X-Nebula-Base-Hash deve ser um SHA-256 hexadecimal.');
      }
      baseHash = normalizeSha256Hex(candidate);
    }
    const mtime = parseMtimeHeader(context.req.header('X-Nebula-Mtime'));
    const result = await service.putFile(
      context.req.query('path') ?? '',
      context.req.raw.body,
      {
        ...(baseHash === undefined ? {} : { baseHash }),
        ...(mtime === undefined ? {} : { mtime })
      }
    );
    return context.json(result);
  });

  const limitDeleteBody = bodyLimit({
    maxSize: DELETE_BODY_LIMIT,
    onError: () => {
      throw new NativeSyncError(
        413,
        'payload_too_large',
        'O corpo da exclusão excede o limite permitido.'
      );
    }
  });

  app.post('/delete', limitDeleteBody, async (context) => {
    let payload: unknown;
    try {
      payload = await context.req.json();
    } catch (error) {
      throw invalidRequest('O corpo da exclusão deve ser um JSON válido.');
    }
    if (!isRecord(payload)) {
      throw invalidRequest('O corpo da exclusão deve ser um objeto JSON.');
    }

    const deletedAt = payload.deletedAt;
    if (deletedAt !== undefined && !isSyncTimestamp(deletedAt)) {
      throw invalidRequest('deletedAt deve ser um timestamp epoch em milissegundos.');
    }

    const rawBaseHash = payload.baseHash;
    let baseHash: string | undefined;
    if (rawBaseHash !== undefined) {
      if (typeof rawBaseHash !== 'string' || !isSha256Hex(rawBaseHash.trim())) {
        throw invalidRequest('baseHash deve ser um SHA-256 hexadecimal.');
      }
      baseHash = normalizeSha256Hex(rawBaseHash.trim());
    }

    const result = await service.deleteFile(typeof payload.path === 'string' ? payload.path : '', {
      ...(deletedAt === undefined ? {} : { deletedAt }),
      ...(baseHash === undefined ? {} : { baseHash })
    });
    return context.json(result);
  });

  app.notFound((context) => {
    return context.json(
      { error: 'not_found', message: 'Rota de sync não encontrada.' },
      404
    );
  });

  app.onError((error, context) => {
    if (error instanceof NativeSyncError) {
      if (error.code === 'conflict' && error.details !== null) {
        return context.json(
          {
            error: 'conflict',
            currentHash: error.details.currentHash,
            currentMtime: error.details.currentMtime
          },
          409
        );
      }
      if (error.status >= 500) {
        console.error('[native-sync] erro interno:', error.cause ?? error);
      }
      return context.json({ error: error.code, message: error.message }, error.status);
    }

    console.error('[native-sync] erro interno:', error);
    return context.json(
      { error: 'internal', message: 'Erro interno no sync nativo.' },
      500
    );
  });

  return app;
}
