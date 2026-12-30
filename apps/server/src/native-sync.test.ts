import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  symlink,
  writeFile
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import type { Hono } from 'hono';
import { createApp } from './app';
import { FileStore } from './file-store';
import { SyncJournal } from './sync-journal';

const TOKEN = 'sync-secret';

interface NativeSyncFixture {
  app: Hono;
  workspace: string;
  outside: string;
}

interface FixtureOptions {
  syncToken?: string;
  authToken?: string;
}

async function createFixture(
  t: TestContext,
  options: FixtureOptions = {}
): Promise<NativeSyncFixture> {
  const base = await mkdtemp(path.join(tmpdir(), 'nebula-native-sync-'));
  const workspace = path.join(base, 'workspace');
  const outside = path.join(base, 'outside');
  await mkdir(workspace, { recursive: true });
  await mkdir(outside, { recursive: true });
  t.after(async () => {
    await rm(base, { recursive: true, force: true });
  });

  const store = await FileStore.create(workspace);
  const journal = await SyncJournal.open(store);
  await journal.reconcile();
  const app = createApp({
    store,
    journal,
    workspaceLabel: 'Native Sync',
    ...(options.syncToken === undefined ? {} : { syncToken: options.syncToken }),
    ...(options.authToken === undefined ? {} : { authToken: options.authToken })
  });
  return { app, workspace, outside };
}

function authHeaders(token = TOKEN): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

function syncUrl(endpoint: 'manifest' | 'file', relativePath?: string): string {
  const base = `/api/sync/${endpoint}`;
  return relativePath === undefined
    ? base
    : `${base}?${new URLSearchParams({ path: relativePath }).toString()}`;
}

function sha256(content: string | Uint8Array): string {
  return createHash('sha256').update(content).digest('hex');
}

function byteLength(content: string | Uint8Array): number {
  return typeof content === 'string' ? Buffer.byteLength(content) : content.byteLength;
}

function putFile(
  app: Hono,
  relativePath: string,
  body: string | Uint8Array,
  headers: Record<string, string> = {}
): Promise<Response> {
  return Promise.resolve(
    app.request(syncUrl('file', relativePath), {
      method: 'PUT',
      headers: { ...authHeaders(), ...headers },
      body
    })
  );
}

async function createFile(
  app: Hono,
  relativePath: string,
  body: string | Uint8Array,
  headers: Record<string, string> = {}
): Promise<{ hash: string; mtime: number; size: number }> {
  const response = await putFile(app, relativePath, body, headers);
  assert.equal(response.status, 200, `PUT ${relativePath}`);
  return (await response.json()) as { ok: true; path: string; hash: string; mtime: number; size: number };
}

test('rotas /api/sync respondem 503 sem NEBULA_SYNC_TOKEN, mesmo com auth web configurada', async (t) => {
  const { app } = await createFixture(t, { authToken: 'web-secret' });

  const responses = [
    await app.request(syncUrl('manifest')),
    await app.request(syncUrl('file', 'nota.md'), { method: 'PUT', body: 'x' }),
    await app.request('/api/sync/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: 'nota.md' })
    })
  ];
  for (const response of responses) {
    assert.equal(response.status, 503);
    assert.equal(((await response.json()) as { error: string }).error, 'sync_disabled');
  }
});

test('aceita Bearer ou X-Nebula-Token e rejeita token ausente ou inválido', async (t) => {
  const { app } = await createFixture(t, {
    syncToken: TOKEN,
    authToken: 'web-secret'
  });

  const missing = await app.request(syncUrl('manifest'));
  assert.equal(missing.status, 401);

  const invalid = await app.request(syncUrl('manifest'), {
    headers: { Authorization: 'Bearer token-errado' }
  });
  assert.equal(invalid.status, 401);

  const bearer = await app.request(syncUrl('manifest'), {
    headers: authHeaders()
  });
  assert.equal(bearer.status, 200);

  const explicit = await app.request(syncUrl('manifest'), {
    headers: { 'X-Nebula-Token': TOKEN }
  });
  assert.equal(explicit.status, 200);
});

test('bloqueia path traversal, caminhos absolutos, ignorados e symlinks para fora', async (t) => {
  const { app, workspace, outside } = await createFixture(t, { syncToken: TOKEN });
  await writeFile(path.join(outside, 'segredo.md'), 'segredo');
  await symlink(path.join(outside, 'segredo.md'), path.join(workspace, 'link.md'));
  await symlink(outside, path.join(workspace, 'pasta-externa'));

  const blockedPaths = [
    '../fora.md',
    'pasta/../../fora.md',
    '/etc/passwd',
    '.nebula/sync-tombstones.json',
    '.git/config.json',
    'node_modules/pacote/index.js',
    'nota.tmp',
    'nota.swp',
    'nota.bak',
    'a\\b.md',
    'a//b.md',
    './nota.md',
    'C:/fora.md',
    'link.md',
    'pasta-externa/segredo.md'
  ];

  for (const blocked of blockedPaths) {
    const getResponse = await app.request(syncUrl('file', blocked), {
      headers: authHeaders()
    });
    assert.equal(getResponse.status, 400, `GET ${blocked}`);

    const putResponse = await putFile(app, blocked, 'conteúdo');
    assert.equal(putResponse.status, 400, `PUT ${blocked}`);
  }
});

test('manifest lista texto, JSON e binário e ignora diretórios e temporários excluídos', async (t) => {
  const { app, workspace, outside } = await createFixture(t, { syncToken: TOKEN });
  const markdown = '# Nota\n';
  const json = '{"nome":"projeto"}\n';
  const binary = new Uint8Array([0, 1, 2, 3, 250, 255]);

  await mkdir(path.join(workspace, 'projetos/alfa/anexos'), { recursive: true });
  await writeFile(path.join(workspace, 'nota.md'), markdown);
  await writeFile(path.join(workspace, 'projetos/alfa/project.json'), json);
  await writeFile(path.join(workspace, 'projetos/alfa/anexos/foto.bin'), binary);

  await mkdir(path.join(workspace, '.git'), { recursive: true });
  await mkdir(path.join(workspace, 'node_modules/pacote'), { recursive: true });
  await writeFile(path.join(workspace, '.git/config.json'), '{}');
  await writeFile(path.join(workspace, 'node_modules/pacote/index.js'), 'x');
  await writeFile(path.join(workspace, 'rascunho.tmp'), 'x');
  await writeFile(path.join(workspace, 'rascunho.swp'), 'x');
  await writeFile(path.join(workspace, 'rascunho.bak'), 'x');
  await writeFile(path.join(outside, 'externo.md'), 'x');
  await symlink(path.join(outside, 'externo.md'), path.join(workspace, 'link.md'));

  const response = await app.request(syncUrl('manifest'), { headers: authHeaders() });
  assert.equal(response.status, 200);
  const manifest = (await response.json()) as {
    version: number;
    generatedAt: string;
    files: Record<string, { hash: string; mtime: number; size: number }>;
    tombstones: Record<string, unknown>;
  };

  assert.equal(manifest.version, 1);
  assert.ok(!Number.isNaN(Date.parse(manifest.generatedAt)));
  assert.deepEqual(Object.keys(manifest.files).sort(), [
    'nota.md',
    'projetos/alfa/anexos/foto.bin',
    'projetos/alfa/project.json'
  ]);
  assert.deepEqual(manifest.tombstones, {});
  assert.equal(manifest.files['nota.md']?.hash, sha256(markdown));
  assert.equal(manifest.files['nota.md']?.size, Buffer.byteLength(markdown));
  assert.equal(manifest.files['projetos/alfa/project.json']?.hash, sha256(json));
  assert.equal(manifest.files['projetos/alfa/anexos/foto.bin']?.hash, sha256(binary));
  assert.equal(manifest.files['projetos/alfa/anexos/foto.bin']?.size, binary.byteLength);

  const diskInfo = await stat(path.join(workspace, 'nota.md'));
  assert.equal(manifest.files['nota.md']?.mtime, Math.floor(diskInfo.mtimeMs));
});

test('PUT e GET preservam texto, binário, hash, tamanho e mtime sem deixar temporários', async (t) => {
  const { app, workspace } = await createFixture(t, { syncToken: TOKEN });
  const mtime = 1_700_000_000_123;
  const text = '# Olá, sync\n';
  const binary = new Uint8Array(Array.from({ length: 4096 }, (_, index) => (index * 31) % 256));

  for (const [relativePath, content] of [
    ['notas/ola.md', text],
    ['projetos/alfa/anexos/dados.bin', binary]
  ] as const) {
    const putResponse = await putFile(app, relativePath, content, {
      'X-Nebula-Mtime': String(mtime)
    });
    assert.equal(putResponse.status, 200);
    const saved = (await putResponse.json()) as {
      ok: boolean;
      path: string;
      hash: string;
      mtime: number;
      size: number;
    };
    assert.equal(saved.ok, true);
    assert.equal(saved.path, relativePath);
    assert.equal(saved.hash, sha256(content));
    assert.equal(saved.size, byteLength(content));
    assert.ok(Number.isInteger(saved.mtime));
    assert.ok(saved.mtime <= mtime && mtime - saved.mtime <= 1000);

    const getResponse = await app.request(syncUrl('file', relativePath), {
      headers: authHeaders()
    });
    assert.equal(getResponse.status, 200);
    assert.equal(getResponse.headers.get('content-type'), 'application/octet-stream');
    assert.equal(getResponse.headers.get('x-nebula-hash'), sha256(content));
    const getMtime = Number(getResponse.headers.get('x-nebula-mtime'));
    assert.ok(Number.isInteger(getMtime));
    assert.equal(getMtime, saved.mtime);
    const received = new Uint8Array(await getResponse.arrayBuffer());
    const expected =
      content instanceof Uint8Array
        ? content
        : new Uint8Array(Buffer.from(content, 'utf8'));
    assert.deepEqual(received, expected);
  }

  assert.deepEqual(await readdir(path.join(workspace, '.nebula/sync-tmp')), []);
  const missing = await app.request(syncUrl('file', 'nao-existe.md'), {
    headers: authHeaders()
  });
  assert.equal(missing.status, 404);
});

test('409 Conflict quando baseHash diverge em PUT ou delete, sem alterar o arquivo', async (t) => {
  const { app, workspace } = await createFixture(t, { syncToken: TOKEN });
  const original = 'versão original';
  const saved = await createFile(app, 'nota.md', original);
  const wrongHash = '0'.repeat(64);

  const conflictPut = await putFile(app, 'nota.md', 'nova versão', {
    'X-Nebula-Base-Hash': wrongHash
  });
  assert.equal(conflictPut.status, 409);
  assert.deepEqual(await conflictPut.json(), {
    error: 'conflict',
    currentHash: saved.hash,
    currentMtime: saved.mtime
  });
  assert.equal(await readFile(path.join(workspace, 'nota.md'), 'utf8'), original);

  const conflictDelete = await app.request('/api/sync/delete', {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: 'nota.md', baseHash: wrongHash, deletedAt: 1 })
  });
  assert.equal(conflictDelete.status, 409);
  assert.deepEqual(await conflictDelete.json(), {
    error: 'conflict',
    currentHash: saved.hash,
    currentMtime: saved.mtime
  });
  assert.equal(await readFile(path.join(workspace, 'nota.md'), 'utf8'), original);

  const manifestResponse = await app.request(syncUrl('manifest'), { headers: authHeaders() });
  const manifest = (await manifestResponse.json()) as {
    files: Record<string, unknown>;
    tombstones: Record<string, unknown>;
  };
  assert.ok(manifest.files['nota.md']);
  assert.deepEqual(manifest.tombstones, {});
});

test('delete registra tombstone persistente e PUT posterior remove o tombstone', async (t) => {
  const { app, workspace } = await createFixture(t, { syncToken: TOKEN });
  const content = 'conteúdo';
  const saved = await createFile(app, 'projetos/alfa/nota.md', content);
  const deletedAt = 1_700_000_000_456;

  const deleteResponse = await app.request('/api/sync/delete', {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      path: 'projetos/alfa/nota.md',
      deletedAt,
      baseHash: saved.hash
    })
  });
  assert.equal(deleteResponse.status, 200);
  assert.deepEqual(await deleteResponse.json(), {
    ok: true,
    path: 'projetos/alfa/nota.md',
    deletedAt
  });
  await assert.rejects(readFile(path.join(workspace, 'projetos/alfa/nota.md')));

  const stored = JSON.parse(
    await readFile(path.join(workspace, '.nebula/sync-tombstones.json'), 'utf8')
  ) as { tombstones: Record<string, { deletedAt: number }> };
  assert.deepEqual(stored, {
    tombstones: {
      'projetos/alfa/nota.md': { deletedAt }
    }
  });

  const manifestAfterDelete = (await (
    await app.request(syncUrl('manifest'), { headers: authHeaders() })
  ).json()) as {
    files: Record<string, unknown>;
    tombstones: Record<string, { deletedAt: number }>;
  };
  assert.equal(manifestAfterDelete.files['projetos/alfa/nota.md'], undefined);
  assert.deepEqual(manifestAfterDelete.tombstones, {
    'projetos/alfa/nota.md': { deletedAt }
  });

  const recreated = await createFile(app, 'projetos/alfa/nota.md', 'recriado');
  assert.equal(recreated.hash, sha256('recriado'));
  const manifestAfterPut = (await (
    await app.request(syncUrl('manifest'), { headers: authHeaders() })
  ).json()) as {
    files: Record<string, unknown>;
    tombstones: Record<string, unknown>;
  };
  assert.ok(manifestAfterPut.files['projetos/alfa/nota.md']);
  assert.deepEqual(manifestAfterPut.tombstones, {});
});

async function webWriteFile(
  app: Hono,
  relativePath: string,
  content: string,
  authToken: string
): Promise<Response> {
  return app.request(syncUrl('file', relativePath).replace('/api/sync/file', '/api/file'), {
    method: 'PUT',
    headers: {
      ...authHeaders(authToken),
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ content })
  });
}

async function fetchManifest(app: Hono): Promise<{
  files: Record<string, { hash: string; mtime: number; size: number }>;
  tombstones: Record<string, { deletedAt: number }>;
}> {
  const response = await app.request(syncUrl('manifest'), { headers: authHeaders() });
  assert.equal(response.status, 200);
  return (await response.json()) as {
    files: Record<string, { hash: string; mtime: number; size: number }>;
    tombstones: Record<string, { deletedAt: number }>;
  };
}

test('delete web grava tombstone nativo compartilhado e recriação web cancela', async (t) => {
  const { app, workspace } = await createFixture(t, {
    syncToken: TOKEN,
    authToken: 'web-secret'
  });
  const relativePath = 'notas/nota.md';
  await createFile(app, relativePath, 'conteúdo inicial');

  const deleteResponse = await app.request(
    `/api/file?${new URLSearchParams({ path: relativePath }).toString()}`,
    {
      method: 'DELETE',
      headers: authHeaders('web-secret')
    }
  );
  assert.equal(deleteResponse.status, 204);
  await assert.rejects(readFile(path.join(workspace, ...relativePath.split('/'))));

  const tombstoneFile = JSON.parse(
    await readFile(path.join(workspace, '.nebula/sync-tombstones.json'), 'utf8')
  ) as { tombstones: Record<string, { deletedAt: number }> };
  const tombstone = tombstoneFile.tombstones[relativePath];
  assert.ok(tombstone);
  assert.ok(Number.isSafeInteger(tombstone.deletedAt) && tombstone.deletedAt > 0);

  const afterDelete = await fetchManifest(app);
  assert.equal(afterDelete.files[relativePath], undefined);
  assert.deepEqual(afterDelete.tombstones, {
    [relativePath]: { deletedAt: tombstone.deletedAt }
  });

  const recreate = await webWriteFile(app, relativePath, 'recriado na web', 'web-secret');
  assert.equal(recreate.status, 204);
  const afterRecreate = await fetchManifest(app);
  assert.ok(afterRecreate.files[relativePath]);
  assert.deepEqual(afterRecreate.tombstones, {});
  assert.equal(afterRecreate.files[relativePath]?.hash, sha256('recriado na web'));
});

test('delete nativo seguido de recriação web produz manifesto válido sem arquivo e tombstone juntos', async (t) => {
  const { app } = await createFixture(t, {
    syncToken: TOKEN,
    authToken: 'web-secret'
  });
  const relativePath = 'projetos/alfa/notas/ideia.md';
  const saved = await createFile(app, relativePath, 'versão 1');

  const deleteResponse = await app.request('/api/sync/delete', {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      path: relativePath,
      baseHash: saved.hash,
      deletedAt: 1_700_000_000_500
    })
  });
  assert.equal(deleteResponse.status, 200);
  const afterNativeDelete = await fetchManifest(app);
  assert.equal(afterNativeDelete.files[relativePath], undefined);
  assert.deepEqual(afterNativeDelete.tombstones, {
    [relativePath]: { deletedAt: 1_700_000_000_500 }
  });

  const recreate = await webWriteFile(app, relativePath, 'versão 2', 'web-secret');
  assert.equal(recreate.status, 204);
  const afterWebRecreate = await fetchManifest(app);
  assert.ok(afterWebRecreate.files[relativePath]);
  assert.ifError(afterWebRecreate.tombstones[relativePath]);
  assert.deepEqual(afterWebRecreate.tombstones, {});
});

test('rename e exclusão de projeto gravam tombstones nativos e escrita cancela', async (t) => {
  const { app } = await createFixture(t, {
    syncToken: TOKEN,
    authToken: 'web-secret'
  });
  const projectManifest = (name: string): string =>
    `${JSON.stringify({
      version: 1,
      name,
      icon: null,
      color: null,
      theme: null,
      createdAt: '2026-12-27T12:00:00.000Z'
    })}\n`;
  await createFile(app, 'projetos/alfa/project.json', projectManifest('Alfa'));
  await createFile(app, 'projetos/beta/project.json', projectManifest('Beta'));
  await createFile(app, 'projetos/alfa/notas/antiga.md', 'nota');
  await createFile(app, 'projetos/alfa/notas/renomeada.md', 'nota');
  assert.equal(
    (await fetchManifest(app)).tombstones['projetos/alfa/notas/antiga.md'],
    undefined
  );

  const renameResponse = await app.request(
    `/api/file?${new URLSearchParams({ path: 'projetos/alfa/notas/antiga.md' }).toString()}`,
    {
      method: 'PATCH',
      headers: { ...authHeaders('web-secret'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'nova.md' })
    }
  );
  assert.equal(renameResponse.status, 204);
  const afterRename = await fetchManifest(app);
  assert.ok(afterRename.files['projetos/alfa/notas/nova.md']);
  assert.ok(afterRename.tombstones['projetos/alfa/notas/antiga.md']);

  const recreateOld = await webWriteFile(
    app,
    'projetos/alfa/notas/antiga.md',
    'recriada',
    'web-secret'
  );
  assert.equal(recreateOld.status, 204);
  const afterRecreateOld = await fetchManifest(app);
  assert.equal(afterRecreateOld.tombstones['projetos/alfa/notas/antiga.md'], undefined);
  assert.ok(afterRecreateOld.files['projetos/alfa/notas/antiga.md']);

  const projectDelete = await app.request(
    `/api/project?${new URLSearchParams({ slug: 'alfa' }).toString()}`,
    {
      method: 'DELETE',
      headers: authHeaders('web-secret')
    }
  );
  assert.equal(projectDelete.status, 204);
  const afterProjectDelete = await fetchManifest(app);
  assert.equal(
    afterProjectDelete.files['projetos/alfa/notas/renomeada.md'],
    undefined
  );
  assert.ok(afterProjectDelete.tombstones['projetos/alfa/notas/renomeada.md']);
  assert.ok(afterProjectDelete.tombstones['projetos/alfa/notas/nova.md']);
});

test('manifesto nunca emite arquivo e tombstone para o mesmo caminho', async (t) => {
  const { app, workspace } = await createFixture(t, { syncToken: TOKEN });
  await mkdir(path.join(workspace, 'notas'), { recursive: true });
  await writeFile(path.join(workspace, 'notas/nota.md'), 'presente');
  await writeFile(
    path.join(workspace, '.nebula/sync-tombstones.json'),
    `${JSON.stringify({
      tombstones: {
        'notas/nota.md': { deletedAt: 1_700_000_000_000 }
      }
    })}\n`
  );

  const manifest = await fetchManifest(app);
  assert.ok(manifest.files['notas/nota.md']);
  assert.equal(manifest.tombstones['notas/nota.md'], undefined);
});

test('falha ao remover pela web restaura o tombstone anterior', async (t) => {
  const { app, workspace } = await createFixture(t, {
    syncToken: TOKEN,
    authToken: 'web-secret'
  });
  const relativePath = 'notas/ausente.md';
  await mkdir(path.join(workspace, '.nebula'), { recursive: true });
  await writeFile(
    path.join(workspace, '.nebula/sync-tombstones.json'),
    `${JSON.stringify({
      tombstones: {
        [relativePath]: { deletedAt: 1_700_000_000_123 }
      }
    })}\n`
  );

  const deleteResponse = await app.request(
    `/api/file?${new URLSearchParams({ path: relativePath }).toString()}`,
    {
      method: 'DELETE',
      headers: authHeaders('web-secret')
    }
  );
  assert.equal(deleteResponse.status, 404);

  const stored = JSON.parse(
    await readFile(path.join(workspace, '.nebula/sync-tombstones.json'), 'utf8')
  ) as { tombstones: Record<string, { deletedAt: number }> };
  assert.deepEqual(stored.tombstones[relativePath], { deletedAt: 1_700_000_000_123 });
});
