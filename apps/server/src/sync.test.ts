import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import type { Hono } from 'hono';
import type {
  ApiErrorBody,
  SyncManifestResponse,
  SyncTombstone
} from '@nebula/shared';
import { createApp } from './app';
import { FileStore } from './file-store';
import { SyncJournal, type SyncJournalOptions } from './sync-journal';
import { appWithDefaultBearer } from './test-helpers';

interface SyncFixture {
  app: Hono;
  store: FileStore;
  journal: SyncJournal;
  workspace: string;
  base: string;
}

function hashOf(content: string | Uint8Array): string {
  return createHash('sha256').update(content).digest('hex');
}

function fileUrl(relativePath: string): string {
  return `/api/file?${new URLSearchParams({ path: relativePath }).toString()}`;
}

async function createFixture(
  t: TestContext,
  options: SyncJournalOptions = {}
): Promise<SyncFixture> {
  const base = await mkdtemp(path.join(tmpdir(), 'nebula-sync-'));
  const workspace = path.join(base, 'workspace');
  await mkdir(workspace, { recursive: true });
  t.after(async () => {
    await rm(base, { recursive: true, force: true });
  });

  const store = await FileStore.create(workspace);
  const journal = await SyncJournal.open(store, options);
  await journal.reconcile();
  const app = appWithDefaultBearer(
    createApp({ store, journal, workspaceLabel: 'Sync', authToken: 'test-sync-override' }),
    'test-sync-override'
  );
  return { app, store, journal, workspace, base };
}

function putFile(app: Hono, relativePath: string, content: string): Promise<Response> {
  return Promise.resolve(
    app.request(fileUrl(relativePath), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content })
    })
  );
}

async function writeFileOk(app: Hono, relativePath: string, content: string): Promise<void> {
  const response = await putFile(app, relativePath, content);
  assert.equal(response.status, 204, `PUT ${relativePath}`);
}

async function deleteFile(app: Hono, relativePath: string): Promise<void> {
  const response = await app.request(fileUrl(relativePath), { method: 'DELETE' });
  assert.equal(response.status, 204, `DELETE ${relativePath}`);
}

async function renameFile(app: Hono, relativePath: string, name: string): Promise<void> {
  const response = await app.request(fileUrl(relativePath), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  });
  assert.equal(response.status, 204, `PATCH ${relativePath}`);
}

async function manifest(app: Hono, since?: number): Promise<SyncManifestResponse> {
  const query = since === undefined ? '' : `?${new URLSearchParams({ since: String(since) })}`;
  const response = await app.request(`/api/journal/manifest${query}`);
  assert.equal(response.status, 200, `manifest${query}`);
  return (await response.json()) as SyncManifestResponse;
}

async function createSector(app: Hono, slug: string): Promise<void> {
  const project = JSON.stringify({
    version: 1,
    name: slug,
    icon: null,
    color: null,
    theme: null,
    createdAt: '2026-12-27T12:00:00.000Z'
  });
  await writeFileOk(app, `projetos/${slug}/project.json`, `${project}\n`);
}

function tombstonePaths(tombstones: readonly SyncTombstone[]): string[] {
  return tombstones.map((tombstone) => tombstone.path).sort();
}

test('manifest registra escrita, rename e o delta desde uma revisão', async (t) => {
  const { app } = await createFixture(t);
  const notePath = 'projetos/alfa/notas/ideia.md';
  const otherPath = 'projetos/alfa/notas/outra.md';
  await writeFileOk(app, notePath, '# Ideia\n');
  await writeFileOk(app, otherPath, '# Outra\n');

  const initial = await manifest(app);
  assert.equal(initial.schemaVersion, 1);
  assert.equal(initial.resetRequired, false);
  assert.equal(initial.revision, 2);
  assert.deepEqual(
    initial.files.map((file) => [file.path, file.sha256, file.size]),
    [
      [notePath, hashOf('# Ideia\n'), Buffer.byteLength('# Ideia\n')],
      [otherPath, hashOf('# Outra\n'), Buffer.byteLength('# Outra\n')]
    ]
  );
  assert.equal(initial.tombstones.length, 0);
  assert.ok(initial.files.every((file) => !Number.isNaN(Date.parse(file.mtime))));

  const renamedPath = 'projetos/alfa/notas/renomeada.md';
  await renameFile(app, notePath, 'renomeada.md');

  const full = await manifest(app);
  assert.equal(full.revision, initial.revision + 1);
  assert.equal(full.resetRequired, false);
  assert.deepEqual(
    full.files.map((file) => file.path),
    [otherPath, renamedPath]
  );
  assert.equal(
    full.files.find((file) => file.path === renamedPath)?.sha256,
    hashOf('# Ideia\n')
  );
  assert.deepEqual(tombstonePaths(full.tombstones), [notePath]);
  assert.equal(full.tombstones[0]?.revision, full.revision);

  const delta = await manifest(app, initial.revision);
  assert.equal(delta.resetRequired, false);
  assert.equal(delta.revision, full.revision);
  assert.deepEqual(
    delta.files.map((file) => file.path),
    [renamedPath]
  );
  assert.deepEqual(tombstonePaths(delta.tombstones), [notePath]);

  const unchanged = await manifest(app, delta.revision);
  assert.equal(unchanged.resetRequired, false);
  assert.deepEqual(unchanged.files, []);
  assert.deepEqual(unchanged.tombstones, []);
});

test('exclusão de projeto gera tombstones de todos os arquivos, inclusive anexos externos', async (t) => {
  const { app, workspace } = await createFixture(t);
  await createSector(app, 'alfa');
  await createSector(app, 'beta');
  const alfaNote = 'projetos/alfa/notas/ideia.md';
  const betaNote = 'projetos/beta/notas/ideia.md';
  await writeFileOk(app, alfaNote, '# Alfa\n');
  await writeFileOk(app, betaNote, '# Beta\n');

  const attachment = 'projetos/alfa/anexos/foto.png';
  await mkdir(path.join(workspace, 'projetos/alfa/anexos'), { recursive: true });
  await writeFile(path.join(workspace, ...attachment.split('/')), new Uint8Array([1, 2, 3, 4]));

  const initial = await manifest(app);
  assert.deepEqual(
    initial.files.map((file) => file.path).sort(),
    [
      'projetos/alfa/project.json',
      attachment,
      alfaNote,
      'projetos/beta/project.json',
      betaNote
    ].sort()
  );

  const deleted = await app.request(`/api/project?${new URLSearchParams({ slug: 'alfa' })}`, {
    method: 'DELETE'
  });
  assert.equal(deleted.status, 204);

  const expectedDeleted = ['projetos/alfa/project.json', attachment, alfaNote].sort();
  const full = await manifest(app);
  assert.equal(full.revision, initial.revision + 1);
  assert.deepEqual(
    full.files.map((file) => file.path).sort(),
    ['projetos/beta/project.json', betaNote].sort()
  );
  assert.deepEqual(tombstonePaths(full.tombstones), expectedDeleted);
  assert.ok(full.tombstones.every((tombstone) => tombstone.revision === full.revision));

  const delta = await manifest(app, initial.revision);
  assert.equal(delta.resetRequired, false);
  assert.deepEqual(delta.files, []);
  assert.deepEqual(tombstonePaths(delta.tombstones), expectedDeleted);
});

test('reconciliação detecta edições, criações e exclusões externas', async (t) => {
  const { app, workspace } = await createFixture(t);
  const editedPath = 'notas/editada.md';
  const deletedPath = 'notas/apagada.md';
  const createdPath = 'notas/criada.md';
  const untouchedPath = 'notas/estavel.md';
  await writeFileOk(app, editedPath, '# versão 1\n');
  await writeFileOk(app, deletedPath, '# será apagada\n');
  await writeFileOk(app, untouchedPath, '# estável\n');

  const initial = await manifest(app);
  await writeFile(path.join(workspace, ...editedPath.split('/')), '# versão 2 externa\n');
  await unlink(path.join(workspace, ...deletedPath.split('/')));
  await writeFile(path.join(workspace, ...createdPath.split('/')), '# criada externa\n');

  const delta = await manifest(app, initial.revision);
  assert.equal(delta.resetRequired, false);
  assert.equal(delta.revision, initial.revision + 1);
  assert.deepEqual(
    delta.files.map((file) => file.path),
    [createdPath, editedPath]
  );
  assert.equal(
    delta.files.find((file) => file.path === editedPath)?.sha256,
    hashOf('# versão 2 externa\n')
  );
  assert.equal(
    delta.files.find((file) => file.path === createdPath)?.sha256,
    hashOf('# criada externa\n')
  );
  assert.deepEqual(tombstonePaths(delta.tombstones), [deletedPath]);
  assert.ok(delta.tombstones.every((tombstone) => tombstone.revision === delta.revision));

  const full = await manifest(app);
  assert.deepEqual(
    full.files.map((file) => file.path),
    [createdPath, editedPath, untouchedPath]
  );
  assert.deepEqual(tombstonePaths(full.tombstones), [deletedPath]);

  const stable = await manifest(app, full.revision);
  assert.equal(stable.revision, full.revision);
  assert.deepEqual(stable.files, []);
  assert.deepEqual(stable.tombstones, []);
});

test('reinício preserva revisão e tombstones e reconcilia mudanças feitas offline', async (t) => {
  const { app, store, workspace } = await createFixture(t);
  const keptPath = 'notas/mantida.md';
  const removedPath = 'notas/removida.md';
  await writeFileOk(app, keptPath, '# Mantida\n');
  await writeFileOk(app, removedPath, '# Removida\n');
  const before = await manifest(app);
  await deleteFile(app, removedPath);
  const afterDelete = await manifest(app);

  await writeFile(path.join(workspace, ...keptPath.split('/')), '# Mantida offline\n');

  const restartedJournal = await SyncJournal.open(store);
  await restartedJournal.reconcile();
  const restartedApp = appWithDefaultBearer(
    createApp({
      store,
      journal: restartedJournal,
      workspaceLabel: 'Sync',
      authToken: 'test-sync-override'
    }),
    'test-sync-override'
  );

  const full = await manifest(restartedApp);
  assert.equal(full.revision, afterDelete.revision + 1);
  assert.equal(full.resetRequired, false);
  assert.deepEqual(
    full.files.map((file) => [file.path, file.sha256]),
    [[keptPath, hashOf('# Mantida offline\n')]]
  );
  assert.deepEqual(tombstonePaths(full.tombstones), [removedPath]);
  assert.equal(full.tombstones[0]?.revision, afterDelete.tombstones[0]?.revision);

  const delta = await manifest(restartedApp, before.revision);
  assert.equal(delta.resetRequired, false);
  assert.deepEqual(
    delta.files.map((file) => file.path),
    [keptPath]
  );
  assert.deepEqual(tombstonePaths(delta.tombstones), [removedPath]);
});

test('cursor anterior aos tombstones retidos exige reset e devolve snapshot completo', async (t) => {
  const { app } = await createFixture(t, { maxTombstones: 2 });
  const paths = ['notas/a.md', 'notas/b.md', 'notas/c.md'];
  for (const relativePath of paths) {
    await writeFileOk(app, relativePath, `# ${relativePath}\n`);
  }
  const initial = await manifest(app);
  assert.equal(initial.files.length, 3);

  for (const relativePath of paths) {
    await deleteFile(app, relativePath);
  }

  const reset = await manifest(app, initial.revision);
  assert.equal(reset.resetRequired, true);
  assert.deepEqual(reset.files, []);
  assert.deepEqual(tombstonePaths(reset.tombstones), paths.slice(1).sort());
  assert.equal(reset.revision, initial.revision + 3);

  const full = await manifest(app);
  assert.equal(full.resetRequired, false);
  assert.equal(full.revision, reset.revision);
  assert.deepEqual(full.files, reset.files);
  assert.deepEqual(full.tombstones, reset.tombstones);

  const exactlyAtFloor = await manifest(app, initial.revision + 1);
  assert.equal(exactlyAtFloor.resetRequired, false);
  assert.deepEqual(tombstonePaths(exactlyAtFloor.tombstones), paths.slice(1).sort());

  const newer = await manifest(app, initial.revision + 2);
  assert.equal(newer.resetRequired, false);
  assert.deepEqual(tombstonePaths(newer.tombstones), paths.slice(2));

  const future = await manifest(app, reset.revision + 10);
  assert.equal(future.resetRequired, true);
  assert.deepEqual(future.revision, reset.revision);

  for (const invalid of ['-1', 'abc', '1.5', '', '1e2']) {
    const query = invalid === '' ? '?since=' : `?since=${encodeURIComponent(invalid)}`;
    const response = await app.request(`/api/journal/manifest${query}`);
    assert.equal(response.status, 400, `esperava 400 para since="${invalid}"`);
    assert.equal((await response.json() as ApiErrorBody).error.code, 'invalid_request');
  }
});

test('escrita idêntica pelo rename não altera a revisão e excluir arquivo não rastreado é seguro', async (t) => {
  const { app, workspace } = await createFixture(t);
  const notePath = 'notas/nota.md';
  await writeFileOk(app, notePath, '# Nota\n');
  const initial = await manifest(app);

  await renameFile(app, notePath, 'nota.md');
  const unchanged = await manifest(app);
  assert.equal(unchanged.revision, initial.revision);
  assert.deepEqual(unchanged.files, initial.files);

  const externalPath = 'notas/externa.md';
  await writeFile(path.join(workspace, ...externalPath.split('/')), '# Externa\n');
  await deleteFile(app, externalPath);
  const afterDelete = await manifest(app);
  assert.deepEqual(
    afterDelete.files.map((file) => file.path),
    [notePath]
  );
  assert.deepEqual(tombstonePaths(afterDelete.tombstones), [externalPath]);
});

test('metadados em .nebula não aparecem na API nem no manifest', async (t) => {
  const { app, workspace } = await createFixture(t);
  await writeFileOk(app, 'notas/nota.md', '# Nota\n');
  await manifest(app);

  const state = JSON.parse(
    await readFile(path.join(workspace, '.nebula/sync.json'), 'utf8')
  ) as { files: Array<{ path: string }> };
  assert.deepEqual(
    state.files.map((file) => file.path),
    ['notas/nota.md']
  );

  const list = (await (await app.request('/api/files')).json()) as {
    entries: Array<{ name: string }>;
  };
  assert.deepEqual(
    list.entries.map((entry) => entry.name),
    ['notas']
  );
  const full = await manifest(app);
  assert.deepEqual(
    full.files.map((file) => file.path),
    ['notas/nota.md']
  );
  assert.equal(full.files.some((file) => file.path.startsWith('.nebula/')), false);
});
