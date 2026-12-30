import assert from 'node:assert/strict';
import test from 'node:test';
import { createStorageAdapter, isTauriRuntime } from '../src/lib/storage/DesktopAdapter.ts';
import { LocalAdapter } from '../src/lib/storage/LocalAdapter.ts';

test('LocalAdapter envia o token apenas quando configurado e preserva a base URL', async () => {
  const calls: { url: string; authorization: string | null }[] = [];
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      authorization: headers.get('Authorization')
    });

    if (url.includes('/attachment')) {
      return new Response(new Blob(['binary'], { type: 'image/png' }), { status: 200 });
    }
    return new Response(JSON.stringify({ entries: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  }) as typeof fetch;

  const authenticated = new LocalAdapter('http://127.0.0.1:4567/api/', {
    accessToken: 'token-somente-em-memoria',
    fetch: fakeFetch
  });
  await authenticated.list();
  await authenticated.readBinary('projetos/alfa/anexos/foto.png');

  assert.deepEqual(calls, [
    {
      url: 'http://127.0.0.1:4567/api/files?path=',
      authorization: 'Bearer token-somente-em-memoria'
    },
    {
      url: 'http://127.0.0.1:4567/api/attachment?path=projetos%2Falfa%2Fanexos%2Ffoto.png',
      authorization: 'Bearer token-somente-em-memoria'
    }
  ]);

  calls.length = 0;
  const browser = new LocalAdapter('/api', { fetch: fakeFetch });
  await browser.list();
  assert.deepEqual(calls, [{ url: '/api/files?path=', authorization: null }]);
});

test('LocalAdapter exclui setor pelo endpoint dedicado com token', async () => {
  const calls: { url: string; method: string; authorization: string | null }[] = [];
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      method: init?.method ?? 'GET',
      authorization: headers.get('Authorization')
    });
    return new Response(null, { status: 204 });
  }) as typeof fetch;

  const adapter = new LocalAdapter('http://127.0.0.1:4567/api', {
    accessToken: 'token-de-teste',
    fetch: fakeFetch
  });
  await adapter.deleteProject('estudos-2026');

  assert.deepEqual(calls, [
    {
      url: 'http://127.0.0.1:4567/api/project?slug=estudos-2026',
      method: 'DELETE',
      authorization: 'Bearer token-de-teste'
    }
  ]);
});

test('fora do Tauri a fábrica mantém o LocalAdapter do navegador', () => {
  assert.equal(isTauriRuntime(), false);
  assert.ok(createStorageAdapter() instanceof LocalAdapter);
});

test('LocalAdapter exporta e importa backup usando o token e a rota correta', async () => {
  const calls: {
    url: string;
    method: string;
    authorization: string | null;
    contentType: string | null;
  }[] = [];
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      method: init?.method ?? 'GET',
      authorization: headers.get('Authorization'),
      contentType: headers.get('Content-Type')
    });
    if (url.endsWith('/backup/export')) {
      return new Response(new Blob(['zip-bytes'], { type: 'application/zip' }), {
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="nebula-backup-2026-12-28.zip"'
        }
      });
    }
    return new Response(
      JSON.stringify({
        mode: 'merge',
        filesAdded: 1,
        filesUpdated: 0,
        filesRemoved: 0,
        totalFiles: 1
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const adapter = new LocalAdapter('http://127.0.0.1:4567/api', {
    accessToken: 'token-backup',
    fetch: fakeFetch
  });

  const backup = await adapter.exportBackup();
  assert.equal(backup.fileName, 'nebula-backup-2026-12-28.zip');
  assert.equal(await backup.blob.text(), 'zip-bytes');

  const summary = await adapter.importBackup(new ArrayBuffer(8), 'merge');
  assert.equal(summary.filesAdded, 1);

  assert.deepEqual(calls, [
    {
      url: 'http://127.0.0.1:4567/api/backup/export',
      method: 'GET',
      authorization: 'Bearer token-backup',
      contentType: null
    },
    {
      url: 'http://127.0.0.1:4567/api/backup/import?mode=merge',
      method: 'POST',
      authorization: 'Bearer token-backup',
      contentType: 'application/zip'
    }
  ]);
});

test('LocalAdapter usa as rotas de autenticação web sem armazenar senha', async () => {
  const calls: { url: string; method: string; body: string | null }[] = [];
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = init?.method ?? 'GET';
    calls.push({ url, method, body: typeof init?.body === 'string' ? init.body : null });
    if (url.endsWith('/auth/status')) {
      return new Response(
        JSON.stringify({ setupRequired: false, authenticated: true, authMode: 'session' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.endsWith('/auth/logout')) {
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify({ authenticated: true, username: 'admin' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  }) as typeof fetch;

  const adapter = new LocalAdapter('/api', { fetch: fakeFetch });
  assert.equal((await adapter.getAuthStatus()).authMode, 'session');
  await adapter.setupAdmin('admin', 'senha-forte-123');
  await adapter.loginAdmin('admin', 'senha-forte-123');
  await adapter.logoutAdmin();

  assert.deepEqual(calls, [
    { url: '/api/auth/status', method: 'GET', body: null },
    {
      url: '/api/auth/setup',
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'senha-forte-123' })
    },
    {
      url: '/api/auth/login',
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'senha-forte-123' })
    },
    { url: '/api/auth/logout', method: 'POST', body: null }
  ]);
});

test('LocalAdapter gerencia tokens de sync apenas pelas rotas administrativas', async () => {
  const calls: { url: string; method: string; body: string | null }[] = [];
  const metadata = {
    id: '0123456789abcdef0123456789abcdef',
    label: 'Notebook',
    prefix: 'nbs_12345678',
    createdAt: '2026-12-30T12:00:00.000Z',
    lastUsedAt: null,
    expiresAt: null
  };
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = init?.method ?? 'GET';
    calls.push({ url, method, body: typeof init?.body === 'string' ? init.body : null });
    if (method === 'DELETE') {
      return new Response(null, { status: 204 });
    }
    if (method === 'POST') {
      return new Response(JSON.stringify({ token: 'nbs_segredo', syncToken: metadata }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    return new Response(
      JSON.stringify({ tokens: [metadata], staticTokenConfigured: true }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const adapter = new LocalAdapter('/api', { fetch: fakeFetch });
  const list = await adapter.listSyncTokens();
  const created = await adapter.createSyncToken({ label: 'Notebook' });
  await adapter.revokeSyncToken(metadata.id);

  assert.equal(list.staticTokenConfigured, true);
  assert.equal(created.token, 'nbs_segredo');
  assert.deepEqual(calls, [
    { url: '/api/sync/tokens', method: 'GET', body: null },
    {
      url: '/api/sync/tokens',
      method: 'POST',
      body: JSON.stringify({ label: 'Notebook' })
    },
    { url: `/api/sync/tokens/${metadata.id}`, method: 'DELETE', body: null }
  ]);
});
