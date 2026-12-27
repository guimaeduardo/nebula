import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import type { MiddlewareHandler } from 'hono';

const HTML_CACHE_CONTROL = 'no-cache';
const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
const ASSET_CACHE_CONTROL = 'public, max-age=3600';

function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

function isNavigationRequest(pathname: string, accept: string | undefined): boolean {
  if (pathname.includes('.') || pathname.includes('%2e') || pathname.includes('%2E')) {
    return false;
  }
  if (accept === undefined || accept.trim() === '') {
    return true;
  }
  return accept.includes('text/html') || accept.includes('*/*');
}

/**
 * Serve a SPA compilada. Arquivos existentes têm prioridade; apenas navegações
 * fora de /api recebem index.html como fallback.
 */
export function createStaticUiHandler(directory: string): MiddlewareHandler | null {
  const root = path.resolve(directory);
  const indexPath = path.join(root, 'index.html');
  if (!existsSync(indexPath)) {
    return null;
  }

  const serveFile = serveStatic({
    root,
    onFound: (filePath, context) => {
      const relativePath = path.relative(root, filePath).split(path.sep).join('/');
      context.header(
        'Cache-Control',
        relativePath.startsWith('_app/immutable/')
          ? IMMUTABLE_CACHE_CONTROL
          : relativePath.endsWith('.html')
            ? HTML_CACHE_CONTROL
            : ASSET_CACHE_CONTROL
      );
      context.header('X-Content-Type-Options', 'nosniff');
    }
  });

  return async (context, next) => {
    const method = context.req.method;
    if (method !== 'GET' && method !== 'HEAD') {
      await next();
      return;
    }
    const pathname = context.req.path;
    if (isApiPath(pathname)) {
      await next();
      return;
    }

    let missing = false;
    const staticResponse = await serveFile(context, async () => {
      missing = true;
    });
    if (!missing && staticResponse !== undefined) {
      return staticResponse;
    }
    if (!isNavigationRequest(pathname, context.req.header('Accept'))) {
      await next();
      return;
    }

    const body = await readFile(indexPath);
    context.header('Content-Type', 'text/html; charset=utf-8');
    context.header('Content-Length', String(body.byteLength));
    context.header('Cache-Control', HTML_CACHE_CONTROL);
    context.header('X-Content-Type-Options', 'nosniff');
    if (method === 'HEAD') {
      return context.body(null, 200);
    }
    return context.body(body, 200);
  };
}
