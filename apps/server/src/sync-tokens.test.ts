import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import type { CreateSyncTokenResponse, SyncTokenListResponse } from '@nebula/shared';
import type { Hono } from 'hono';
import { createApp } from './app';
import { FileStore } from './file-store';
import { SyncJournal } from './sync-journal';
import { SyncTokenStore, syncTokenStorePath } from './sync-tokens/store';

interface FixtureOptions {
  authToken?: string;
  syncToken?: string;
  clock?: { now: number };
  usageFlushDelayMs?: number;
  prepareStore?: (filePath: string) => Promise<void>;
}

interface Fixture {
  app: Hono;
  workspace: string;
  store: SyncTokenStore;
  tokenFile: string;
  clock: { now: number };
}

async function createFixture(t: TestContext, options: FixtureOptions = {}): Promise<Fixture> {
  const base = await mkdtemp(path.join(tmpdir(), 'nebula-sync-tokens-'));
  const workspace = path.join(base, 'workspace');
  await mkdir(workspace, { recursive: true });
  t.after(async () => {
    await rm(base, { recursive: true, force: true });
  });
  const clock = options.clock ?? { now: Date.now() };
  const tokenFile = syncTokenStorePath(workspace);
  if (options.prepareStore !== undefined) {
    await mkdir(path.dirname(tokenFile), { recursive: true });
    await options.prepareStore(tokenFile);
  }
  const tokenStore = await SyncTokenStore.open(tokenFile, {
    now: () => clock.now,
    ...(options.usageFlushDelayMs === undefined
      ? {}
      : { usageFlushDelayMs: options.usageFlushDelayMs })
  });
  t.after(() => tokenStore.close());

  const store = await FileStore.create(workspace);
  const journal = await SyncJournal.open(store);
  await journal.reconcile();
  const app = createApp({
    store,
    journal,
    workspaceLabel: 'Tokens',
    tokenStore,
    now: () => clock.now,
    ...(options.authToken === undefined ? {} : { authToken: options.authToken }),
    ...(options.syncToken === undefined ? {} : { syncToken: options.syncToken })
  });
  return { app, workspace, store: tokenStore, tokenFile, clock };
}

function adminHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

function basicAdminHeaders(password: string): Record<string, string> {
  return {
    Authorization: `Basic ${Buffer.from(`admin:${password}`, 'utf8').toString('base64')}`
  };
}

function createToken(
  app: Hono,
  label: string,
  adminToken: string,
  expiresAt?: string
): Promise<Response> {
  return Promise.resolve(
    app.request('/api/sync/tokens', {
      method: 'POST',
      headers: { ...adminHeaders(adminToken), 'Content-Type': 'application/json' },
      body: JSON.stringify({ label, ...(expiresAt === undefined ? {} : { expiresAt }) })
    })
  );
}

async function createTokenOk(
  app: Hono,
  label: string,
  adminToken: string,
  expiresAt?: string
): Promise<CreateSyncTokenResponse> {
  const response = await createToken(app, label, adminToken, expiresAt);
  assert.equal(response.status, 201);
  return (await response.json()) as CreateSyncTokenResponse;
}

function listTokens(app: Hono, adminToken: string): Promise<Response> {
  return Promise.resolve(
    app.request('/api/sync/tokens', { headers: adminHeaders(adminToken) })
  );
}

function syncRequest(app: Hono, token: string, header: 'bearer' | 'explicit' = 'bearer'): Promise<Response> {
  return Promise.resolve(
    app.request('/api/sync/manifest', {
      headers:
        header === 'bearer'
          ? { Authorization: `Bearer ${token}` }
          : { 'X-Nebula-Token': token }
    })
  );
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

test('gestão de tokens falha fechada sem sessão ou override configurado', async (t) => {
  const { app } = await createFixture(t, { syncToken: 'legacy-token' });
  const list = await app.request('/api/sync/tokens');
  const create = await app.request('/api/sync/tokens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ label: 'Sem admin' })
  });
  const revoke = await app.request('/api/sync/tokens/0123456789abcdef0123456789abcdef', {
    method: 'DELETE'
  });

  assert.equal(list.status, 401);
  assert.equal(create.status, 401);
  assert.equal(revoke.status, 401);
  assert.equal(list.headers.get('WWW-Authenticate'), null);
  assert.equal(((await list.json()) as { error: { code: string } }).error.code, 'unauthorized');
});

test('exige sessão ou Bearer de override e nunca aceita um token de sync nelas', async (t) => {
  const admin = 'admin-secret';
  const { app } = await createFixture(t, { authToken: admin });

  const missing = await app.request('/api/sync/tokens');
  assert.equal(missing.status, 401);
  assert.equal(missing.headers.get('WWW-Authenticate'), null);

  const invalid = await app.request('/api/sync/tokens', {
    headers: adminHeaders('errada')
  });
  assert.equal(invalid.status, 401);

  const basic = await app.request('/api/sync/tokens', { headers: basicAdminHeaders(admin) });
  assert.equal(basic.status, 401);
  const bearer = await listTokens(app, admin);
  assert.equal(bearer.status, 200);

  const created = await createTokenOk(app, 'Notebook', admin);
  const asAdmin = await listTokens(app, created.token);
  assert.equal(asAdmin.status, 401);
  const adminAsSync = await syncRequest(app, admin);
  assert.equal(adminAsSync.status, 401);
});

test('mutações rejeitam outra origem e aceitam HTTPS atrás de proxy no mesmo host', async (t) => {
  const admin = 'admin-secret';
  const { app } = await createFixture(t, { authToken: admin });
  const crossOrigin = await app.request('/api/sync/tokens', {
    method: 'POST',
    headers: {
      ...adminHeaders(admin),
      'Content-Type': 'application/json',
      Origin: 'https://outro.example'
    },
    body: JSON.stringify({ label: 'CSRF' })
  });
  assert.equal(crossOrigin.status, 403);

  const proxiedHttps = await app.request('/api/sync/tokens', {
    method: 'POST',
    headers: {
      ...adminHeaders(admin),
      'Content-Type': 'application/json',
      Origin: 'https://localhost'
    },
    body: JSON.stringify({ label: 'Proxy HTTPS' })
  });
  assert.equal(proxiedHttps.status, 201);
});

test('criação revela o token uma única vez e persiste apenas hash e metadados', async (t) => {
  const admin = 'admin-secret';
  const { app, tokenFile } = await createFixture(t, { authToken: admin });
  const created = await createTokenOk(app, '  Notebook pessoal  ', admin);

  assert.match(created.token, /^nbs_[A-Za-z0-9_-]{43}$/);
  assert.equal(created.syncToken.label, 'Notebook pessoal');
  assert.equal(created.syncToken.prefix, created.token.slice(0, 12));
  assert.equal(created.syncToken.lastUsedAt, null);
  assert.equal(created.syncToken.expiresAt, null);
  assert.equal('hash' in created.syncToken, false);
  assert.equal(JSON.stringify(created.syncToken).includes(created.token), false);

  const list = await listTokens(app, admin);
  assert.equal(list.status, 200);
  const text = await list.text();
  assert.equal(text.includes(created.token), false);
  assert.equal(text.includes(sha256(created.token)), false);
  const body = JSON.parse(text) as SyncTokenListResponse;
  assert.equal(body.tokens.length, 1);
  assert.equal(body.staticTokenConfigured, false);

  const persisted = await readFile(tokenFile, 'utf8');
  assert.equal(persisted.includes(created.token), false);
  const parsed = JSON.parse(persisted) as {
    version: number;
    tokens: Array<Record<string, unknown>>;
  };
  assert.equal(parsed.version, 1);
  assert.equal(parsed.tokens.length, 1);
  assert.deepEqual(Object.keys(parsed.tokens[0] ?? {}).sort(), [
    'createdAt',
    'expiresAt',
    'hash',
    'id',
    'label',
    'lastUsedAt',
    'prefix'
  ]);
  assert.equal(parsed.tokens[0]?.hash, sha256(created.token));
  if (process.platform !== 'win32') {
    const mode = (await stat(tokenFile)).mode & 0o777;
    assert.equal(mode & 0o077, 0, 'o arquivo de tokens deve ser privado do usuário');
  }
});

test('token armazenado autentica sync, registra lastUsedAt e a revogação é imediata e persistente', async (t) => {
  const admin = 'admin-secret';
  const clock = { now: Date.parse('2026-12-30T12:00:00.000Z') };
  const { app, store, tokenFile, workspace } = await createFixture(t, { authToken: admin, clock });

  assert.equal((await syncRequest(app, 'qualquer-coisa')).status, 503);

  const created = await createTokenOk(app, 'Desktop', admin);
  assert.equal((await syncRequest(app, created.token)).status, 200);
  await store.flushUsage();

  const list = (await (await listTokens(app, admin)).json()) as SyncTokenListResponse;
  assert.equal(list.tokens[0]?.lastUsedAt, new Date(clock.now).toISOString());
  const persisted = JSON.parse(await readFile(tokenFile, 'utf8')) as {
    tokens: Array<{ id: string; lastUsedAt: string | null }>;
  };
  assert.equal(persisted.tokens[0]?.lastUsedAt, new Date(clock.now).toISOString());

  const revoke = await app.request(`/api/sync/tokens/${created.syncToken.id}`, {
    method: 'DELETE',
    headers: adminHeaders(admin)
  });
  assert.equal(revoke.status, 204);
  assert.equal((await syncRequest(app, created.token)).status, 503);
  const after = (await (await listTokens(app, admin)).json()) as SyncTokenListResponse;
  assert.equal(after.tokens.length, 0);

  const reopened = await SyncTokenStore.open(tokenFile);
  t.after(() => reopened.close());
  assert.equal(reopened.isAvailable, true);
  assert.deepEqual(reopened.list(), []);

  const second = await createTokenOk(app, 'Outro', admin);
  const third = await createTokenOk(app, 'Terceiro', admin);
  const reopenedAfterCreate = await SyncTokenStore.open(tokenFile);
  t.after(() => reopenedAfterCreate.close());
  assert.deepEqual(
    reopenedAfterCreate.list().map((token) => token.id).sort(),
    [second.syncToken.id, third.syncToken.id].sort()
  );
  assert.equal((await readFile(path.join(workspace, '.nebula', 'sync-tokens.json'), 'utf8')).includes(second.token), false);
});

test('mantém o token estático legado em paralelo aos tokens com hash', async (t) => {
  const admin = 'admin-secret';
  const legacy = 'legacy-token';
  const { app } = await createFixture(t, { authToken: admin, syncToken: legacy });
  const created = await createTokenOk(app, 'Novo', admin);

  assert.equal((await syncRequest(app, legacy)).status, 200);
  assert.equal((await syncRequest(app, created.token, 'explicit')).status, 200);
  const list = (await (await listTokens(app, admin)).json()) as SyncTokenListResponse;
  assert.equal(list.staticTokenConfigured, true);

  await app.request(`/api/sync/tokens/${created.syncToken.id}`, {
    method: 'DELETE',
    headers: adminHeaders(admin)
  });
  assert.equal((await syncRequest(app, created.token)).status, 401);
  assert.equal((await syncRequest(app, legacy)).status, 200);
});

test('expiração invalida o token sem removê-lo da lista', async (t) => {
  const admin = 'admin-secret';
  const clock = { now: Date.parse('2026-12-30T12:00:00.000Z') };
  const { app } = await createFixture(t, { authToken: admin, clock });
  const expiresAt = new Date(clock.now + 60_000).toISOString();
  const created = await createTokenOk(app, 'Temporário', admin, expiresAt);

  assert.equal((await syncRequest(app, created.token)).status, 200);
  clock.now += 61_000;
  assert.equal((await syncRequest(app, created.token)).status, 503);
  const list = (await (await listTokens(app, admin)).json()) as SyncTokenListResponse;
  assert.equal(list.tokens[0]?.expiresAt, expiresAt);
});

test('um flush atrasado de lastUsedAt nunca ressuscita um token revogado', async (t) => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'nebula-sync-token-store-'));
  t.after(async () => {
    await rm(workspace, { recursive: true, force: true });
  });
  const tokenFile = syncTokenStorePath(workspace);
  const clock = { now: Date.parse('2026-12-30T12:00:00.000Z') };
  const store = await SyncTokenStore.open(tokenFile, {
    now: () => clock.now,
    usageFlushDelayMs: 60 * 60_000
  });
  t.after(() => store.close());

  const created = await store.create({ label: 'Efêmero' });
  store.recordUsage(created.syncToken.id, clock.now);
  assert.equal(await store.revoke(created.syncToken.id), true);
  store.recordUsage(created.syncToken.id, clock.now + 1000);
  await store.flushUsage();

  const content = await readFile(tokenFile, 'utf8');
  assert.equal(content.includes(created.syncToken.id), false);
  assert.equal(content.includes(created.token), false);
  const reopened = await SyncTokenStore.open(tokenFile);
  t.after(() => reopened.close());
  assert.deepEqual(reopened.list(), []);

  // Também cobre um flush já enfileirado concorrendo com a revogação e um
  // timer real agendado antes da revogação.
  const concurrentFile = path.join(workspace, 'concurrent.json');
  const concurrent = await SyncTokenStore.open(concurrentFile, {
    now: () => clock.now,
    usageFlushDelayMs: 10
  });
  t.after(() => concurrent.close());
  const second = await concurrent.create({ label: 'Concorrente' });
  concurrent.recordUsage(second.syncToken.id, clock.now);
  const flushing = concurrent.flushUsage();
  const revoking = concurrent.revoke(second.syncToken.id);
  await Promise.all([flushing, revoking]);
  concurrent.recordUsage(second.syncToken.id, clock.now + 1000);
  await new Promise((resolve) => setTimeout(resolve, 25));
  const concurrentReopened = await SyncTokenStore.open(concurrentFile);
  t.after(() => concurrentReopened.close());
  assert.deepEqual(concurrentReopened.list(), []);
});

test('arquivo de tokens corrompido falha fechado, mas preserva o token estático', async (t) => {
  const admin = 'admin-secret';
  const legacy = 'legacy-token';
  const { app, tokenFile } = await createFixture(t, {
    authToken: admin,
    syncToken: legacy,
    prepareStore: async (filePath) => {
      await writeFile(filePath, '{ isto não é json', 'utf8');
    }
  });

  assert.equal((await syncRequest(app, legacy)).status, 200);
  const list = await listTokens(app, admin);
  assert.equal(list.status, 503);
  assert.equal((await createToken(app, 'Bloqueado', admin)).status, 503);
  assert.equal(await readFile(tokenFile, 'utf8'), '{ isto não é json');
});

test('limita tentativas de autenticação administrativa e de sync', async (t) => {
  const admin = 'admin-secret';
  const clock = { now: Date.parse('2026-12-30T12:00:00.000Z') };
  const { app } = await createFixture(t, { authToken: admin, clock });

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const response = await app.request('/api/sync/tokens', {
      headers: basicAdminHeaders('errada')
    });
    assert.equal(response.status, 401);
  }
  const blocked = await app.request('/api/sync/tokens', { headers: adminHeaders(admin) });
  assert.equal(blocked.status, 429);
  assert.equal(Number(blocked.headers.get('Retry-After')) > 0, true);
  clock.now += 15 * 60_000 + 1;
  assert.equal((await listTokens(app, admin)).status, 200);

  const created = await createTokenOk(app, 'Desktop', admin);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal((await syncRequest(app, `invalido-${attempt}`)).status, 401);
  }
  const syncBlocked = await syncRequest(app, created.token);
  assert.equal(syncBlocked.status, 429);
  assert.equal(Number(syncBlocked.headers.get('Retry-After')) > 0, true);
  clock.now += 15 * 60_000 + 1;
  assert.equal((await syncRequest(app, created.token)).status, 200);
});
