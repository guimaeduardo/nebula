import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import type { AuthStatusResponse, CreateSyncTokenResponse } from '@nebula/shared';
import type { Hono } from 'hono';
import { AdminCredentialStore, adminCredentialPath } from './admin-credentials';
import { createApp } from './app';
import { FileStore } from './file-store';
import { RateLimiter } from './rate-limit';
import { SyncJournal } from './sync-journal';
import { SyncTokenStore, syncTokenStorePath } from './sync-tokens/store';

const PASSWORD = 'senha-forte-123';

interface FixtureOptions {
  authToken?: string;
  clock?: { now: number };
  corruptAdmin?: boolean;
}

interface Fixture {
  app: Hono;
  workspace: string;
  adminStore: AdminCredentialStore;
  adminFile: string;
  clock: { now: number };
  limiter: RateLimiter;
}

async function createFixture(t: TestContext, options: FixtureOptions = {}): Promise<Fixture> {
  const base = await mkdtemp(path.join(tmpdir(), 'nebula-auth-'));
  const workspace = path.join(base, 'workspace');
  await mkdir(path.join(workspace, '.nebula'), { recursive: true });
  t.after(async () => {
    await rm(base, { recursive: true, force: true });
  });
  const clock = options.clock ?? { now: Date.parse('2026-12-30T12:00:00.000Z') };
  const adminFile = adminCredentialPath(workspace);
  if (options.corruptAdmin) {
    await writeFile(adminFile, '{ inválido', 'utf8');
  }
  const adminStore = await AdminCredentialStore.open(adminFile, () => clock.now);
  const tokenStore = await SyncTokenStore.open(syncTokenStorePath(workspace), {
    now: () => clock.now
  });
  t.after(() => tokenStore.close());
  const limiter = new RateLimiter(() => clock.now);
  const store = await FileStore.create(workspace);
  const journal = await SyncJournal.open(store);
  await journal.reconcile();
  const app = createApp({
    store,
    journal,
    workspaceLabel: 'Auth',
    adminStore,
    tokenStore,
    rateLimiter: limiter,
    now: () => clock.now,
    ...(options.authToken === undefined ? {} : { authToken: options.authToken })
  });
  return { app, workspace, adminStore, adminFile, clock, limiter };
}

function jsonRequest(
  _url: string,
  body: unknown,
  headers: Record<string, string> = {}
): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body)
  };
}

function sessionCookie(response: Response): string {
  const setCookie = response.headers.get('set-cookie');
  assert.ok(setCookie !== null, 'Set-Cookie ausente');
  return setCookie.split(';')[0] ?? '';
}

async function setupOk(app: Hono, username = 'admin'): Promise<string> {
  const response = await app.request(
    '/api/auth/setup',
    jsonRequest('/api/auth/setup', { username, password: PASSWORD })
  );
  assert.equal(response.status, 201);
  return sessionCookie(response);
}

async function loginOk(app: Hono, username = 'admin'): Promise<string> {
  const response = await app.request(
    '/api/auth/login',
    jsonRequest('/api/auth/login', { username, password: PASSWORD })
  );
  assert.equal(response.status, 200);
  return sessionCookie(response);
}

test('primeiro setup cria admin.json, inicia sessão e não expõe popup Basic', async (t) => {
  const { app, adminFile } = await createFixture(t);

  const initial = (await (await app.request('/api/auth/status')).json()) as AuthStatusResponse;
  assert.deepEqual(initial, {
    setupRequired: true,
    authenticated: false,
    authMode: 'setup'
  });

  const protectedResponse = await app.request('/api/files');
  assert.equal(protectedResponse.status, 401);
  assert.equal(protectedResponse.headers.get('www-authenticate'), null);

  const setup = await app.request(
    '/api/auth/setup',
    jsonRequest('/api/auth/setup', { username: 'admin', password: PASSWORD })
  );
  assert.equal(setup.status, 201);
  const cookie = sessionCookie(setup);
  assert.match(cookie, /^nebula_session=/);
  const setCookie = setup.headers.get('set-cookie') ?? '';
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Lax/);
  assert.equal(setCookie.includes('Secure'), false);

  const status = (await (
    await app.request('/api/auth/status', { headers: { Cookie: cookie } })
  ).json()) as AuthStatusResponse;
  assert.deepEqual(status, {
    setupRequired: false,
    authenticated: true,
    authMode: 'session'
  });
  assert.equal((await app.request('/api/files', { headers: { Cookie: cookie } })).status, 200);
  assert.equal(
    (await app.request('/api/sync/tokens', { headers: { Cookie: cookie } })).status,
    200
  );

  const record = JSON.parse(await readFile(adminFile, 'utf8')) as Record<string, unknown>;
  assert.deepEqual(Object.keys(record).sort(), [
    'createdAt',
    'passwordHash',
    'updatedAt',
    'username'
  ]);
  assert.equal(record.username, 'admin');
  assert.match(String(record.passwordHash), /^scrypt\$/);
  assert.equal(String(record.passwordHash).includes(PASSWORD), false);
  if (process.platform !== 'win32') {
    assert.equal((await stat(adminFile)).mode & 0o077, 0);
  }

  const second = await app.request(
    '/api/auth/setup',
    jsonRequest('/api/auth/setup', { username: 'outro', password: 'outra-senha-123' })
  );
  assert.equal(second.status, 409);
  const secondWithSession = await app.request(
    '/api/auth/setup',
    jsonRequest(
      '/api/auth/setup',
      { username: 'outro', password: 'outra-senha-123' },
      { Cookie: cookie }
    )
  );
  assert.equal(secondWithSession.status, 409);

  const logout = await app.request('/api/auth/logout', {
    method: 'POST',
    headers: { Cookie: cookie }
  });
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get('set-cookie') ?? '', /Max-Age=0/);
  assert.equal((await app.request('/api/files', { headers: { Cookie: cookie } })).status, 401);
});

test('setups concorrentes produzem apenas uma conta e o segundo retorna 409', async (t) => {
  const { app } = await createFixture(t);
  const responses = await Promise.all([
    app.request(
      '/api/auth/setup',
      jsonRequest('/api/auth/setup', { username: 'primeiro', password: PASSWORD })
    ),
    app.request(
      '/api/auth/setup',
      jsonRequest('/api/auth/setup', { username: 'segundo', password: PASSWORD })
    )
  ]);
  assert.deepEqual(
    responses.map((response) => response.status).sort(),
    [201, 409]
  );
});

test('senha errada retorna 401, login cria cookie e allowlist administrativa funciona', async (t) => {
  const { app, clock } = await createFixture(t);
  await setupOk(app);

  const wrong = await app.request(
    '/api/auth/login',
    jsonRequest('/api/auth/login', { username: 'admin', password: 'senha-errada-123' })
  );
  assert.equal(wrong.status, 401);
  assert.equal(wrong.headers.get('www-authenticate'), null);

  for (let attempt = 0; attempt < 9; attempt += 1) {
    const response = await app.request(
      '/api/auth/login',
      jsonRequest('/api/auth/login', { username: 'admin', password: 'senha-errada-123' })
    );
    assert.equal(response.status, 401);
  }
  const blocked = await app.request(
    '/api/auth/login',
    jsonRequest('/api/auth/login', { username: 'admin', password: PASSWORD })
  );
  assert.equal(blocked.status, 429);
  assert.equal(Number(blocked.headers.get('retry-after')) > 0, true);
  clock.now += 15 * 60_000 + 1;

  const cookie = await loginOk(app);
  assert.equal(
    (await app.request('/api/sync/tokens', { headers: { Cookie: cookie } })).status,
    200
  );

  const created = await app.request('/api/sync/tokens', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ label: 'Notebook' })
  });
  assert.equal(created.status, 201);
  const rawSyncToken = ((await created.json()) as CreateSyncTokenResponse).token;
  const asAdmin = await app.request('/api/sync/tokens', {
    headers: { Authorization: `Bearer ${rawSyncToken}` }
  });
  assert.equal(asAdmin.status, 401);
  assert.equal(asAdmin.headers.get('www-authenticate'), null);
});

test('NEBULA_AUTH_TOKEN continua como override Bearer e protege o setup inicial', async (t) => {
  const { app, adminFile } = await createFixture(t, { authToken: 'override-secreto' });
  const bearer = { Authorization: 'Bearer override-secreto' };

  const status = (await (await app.request('/api/auth/status')).json()) as AuthStatusResponse;
  assert.deepEqual(status, {
    setupRequired: true,
    authenticated: false,
    authMode: 'token'
  });
  assert.equal(
    ((await (
      await app.request('/api/auth/status', { headers: bearer })
    ).json()) as AuthStatusResponse).authenticated,
    true
  );
  assert.equal((await app.request('/api/files', { headers: bearer })).status, 200);
  assert.equal((await app.request('/api/sync/tokens', { headers: bearer })).status, 200);

  const setupWithoutBearer = await app.request(
    '/api/auth/setup',
    jsonRequest('/api/auth/setup', { username: 'admin', password: PASSWORD })
  );
  assert.equal(setupWithoutBearer.status, 403);

  const setupWithBearer = await app.request(
    '/api/auth/setup',
    jsonRequest(
      '/api/auth/setup',
      { username: 'admin', password: PASSWORD },
      bearer
    )
  );
  assert.equal(setupWithBearer.status, 201);
  assert.ok(await readFile(adminFile, 'utf8'));

  const second = await app.request(
    '/api/auth/setup',
    jsonRequest(
      '/api/auth/setup',
      { username: 'outro', password: PASSWORD },
      bearer
    )
  );
  assert.equal(second.status, 409);
  assert.equal((await app.request('/api/files', { headers: bearer })).status, 200);
});

test('Origin aceita o host público atrás de proxy e rejeita outra origem', async (t) => {
  const { app } = await createFixture(t);
  const crossOrigin = await app.request('http://nebula.home/api/auth/setup', {
    ...jsonRequest(
      'http://nebula.home/api/auth/setup',
      { username: 'admin', password: PASSWORD },
      { Origin: 'http://outro.home' }
    )
  });
  assert.equal(crossOrigin.status, 403);

  const proxied = await app.request('http://nebula.home/api/auth/setup', {
    ...jsonRequest(
      'http://nebula.home/api/auth/setup',
      { username: 'admin', password: PASSWORD },
      { Origin: 'http://nebula.home', Host: 'nebula.home' }
    )
  });
  assert.equal(proxied.status, 201);
});

test('cookie recebe Secure em HTTPS e com X-Forwarded-Proto https', async (t) => {
  const https = await createFixture(t);
  const secureSetup = await https.app.request(
    'https://nebula.home/api/auth/setup',
    jsonRequest('https://nebula.home/api/auth/setup', {
      username: 'admin',
      password: PASSWORD
    })
  );
  assert.equal(secureSetup.status, 201);
  assert.match(secureSetup.headers.get('set-cookie') ?? '', /; Secure/);

  const proxied = await createFixture(t);
  const proxiedSetup = await proxied.app.request(
    'http://nebula.home/api/auth/setup',
    jsonRequest(
      'http://nebula.home/api/auth/setup',
      { username: 'admin', password: PASSWORD },
      { 'X-Forwarded-Proto': 'https' }
    )
  );
  assert.equal(proxiedSetup.status, 201);
  assert.match(proxiedSetup.headers.get('set-cookie') ?? '', /; Secure/);
});

test('admin.json inválido falha fechado, mas o override Bearer recupera o acesso', async (t) => {
  const { app } = await createFixture(t, {
    corruptAdmin: true,
    authToken: 'override-recuperacao'
  });
  assert.equal((await app.request('/api/auth/status')).status, 503);
  assert.equal(
    (
      await app.request(
        '/api/auth/login',
        jsonRequest('/api/auth/login', { username: 'admin', password: PASSWORD })
      )
    ).status,
    503
  );
  assert.equal(
    (
      await app.request('/api/files', {
        headers: { Authorization: 'Bearer override-recuperacao' }
      })
    ).status,
    200
  );
});
