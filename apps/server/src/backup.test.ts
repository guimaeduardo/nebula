import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { strToU8, unzipSync, zipSync } from 'fflate';
import {
  BACKUP_FORMAT,
  BACKUP_MANIFEST_FILE,
  BACKUP_VERSION,
  type BackupImportMode
} from '@nebula/shared';
import {
  createWorkspaceBackup,
  parseWorkspaceBackupArchive,
  restoreWorkspaceBackup
} from './backup';
import { WorkspaceError } from './errors';
import { FileStore } from './file-store';
import { SyncJournal } from './sync-journal';

async function createStore(t: TestContext, root: string) {
  const store = await FileStore.create(root);
  const journal = await SyncJournal.open(store);
  await journal.reconcile();
  t.after(async () => {
    await rm(path.dirname(root), { recursive: true, force: true });
  });
  return { store, journal };
}

async function write(root: string, relativePath: string, content: string | Uint8Array) {
  const target = path.join(root, ...relativePath.split('/'));
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
}

function makeArchive(files: Record<string, string>, includeManifest = true): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  if (includeManifest) {
    entries[BACKUP_MANIFEST_FILE] = strToU8(
      JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION })
    );
  }
  for (const [name, content] of Object.entries(files)) {
    entries[name] = strToU8(content);
  }
  return zipSync(entries);
}

async function exists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

test('exporta apenas .md/.json e ignora metadados, anexos e caches', async (t) => {
  const base = await mkdtemp(path.join(tmpdir(), 'nebula-backup-'));
  const root = path.join(base, 'workspace');
  const { store, journal } = await createStore(t, root);

  await write(root, 'settings.json', '{"version":1}\n');
  await write(root, 'projetos/alfa/project.json', '{"version":1,"name":"Alfa"}\n');
  await write(root, 'projetos/alfa/notas/ideia.md', '# Ideia\n');
  await write(root, 'projetos/alfa/boards/tarefas.kanban.json', '{"id":"k1"}\n');
  await write(root, 'projetos/alfa/anexos/foto.png', new Uint8Array([1, 2, 3]));
  await write(root, '.cache/temporario.md', '# Cache\n');
  await write(root, 'projetos/alfa/notas/.rascunho.md', '# Oculto\n');
  await write(root, 'projetos/alfa/notas/arquivo.tmp.md', '# Temporário\n');
  await journal.reconcile();

  const { bytes, fileName } = await createWorkspaceBackup(store, journal);
  assert.match(fileName, /^nebula-backup-\d{4}-\d{2}-\d{2}\.zip$/);

  const keys = Object.keys(unzipSync(bytes)).sort();
  assert.ok(keys.includes(BACKUP_MANIFEST_FILE));
  assert.ok(keys.includes('workspace/settings.json'));
  assert.ok(keys.includes('workspace/projetos/alfa/notas/ideia.md'));
  assert.ok(keys.includes('workspace/projetos/alfa/boards/tarefas.kanban.json'));
  assert.equal(keys.includes('workspace/.nebula/sync.json'), false);
  assert.equal(keys.includes('workspace/projetos/alfa/anexos/foto.png'), false);
  assert.equal(keys.includes('workspace/.cache/temporario.md'), false);
  assert.equal(keys.includes('workspace/projetos/alfa/notas/.rascunho.md'), false);
});

test('merge preserva arquivos locais e atualiza apenas os presentes no ZIP', async (t) => {
  const base = await mkdtemp(path.join(tmpdir(), 'nebula-backup-'));
  const sourceRoot = path.join(base, 'source');
  const targetRoot = path.join(base, 'target');
  const source = await createStore(t, sourceRoot);
  const target = await createStore(t, targetRoot);

  await write(sourceRoot, 'settings.json', '{"version":1,"theme":"blue"}\n');
  await write(sourceRoot, 'projetos/alfa/notas/ideia.md', '# Ideia do backup\n');
  const { bytes } = await createWorkspaceBackup(source.store, source.journal);

  await write(targetRoot, 'settings.json', '{"version":1,"theme":"dark"}\n');
  await write(targetRoot, 'projetos/alfa/notas/local.md', '# Nota local\n');
  await target.journal.reconcile();

  const summary = await restoreWorkspaceBackup(
    target.store,
    target.journal,
    bytes,
    'merge'
  );
  assert.equal(summary.mode, 'merge');
  assert.equal(summary.filesAdded, 1);
  assert.equal(summary.filesUpdated, 1);
  assert.equal(summary.filesRemoved, 0);
  assert.equal(await readFile(path.join(targetRoot, 'settings.json'), 'utf8'), '{"version":1,"theme":"blue"}\n');
  assert.equal(
    await readFile(path.join(targetRoot, 'projetos/alfa/notas/ideia.md'), 'utf8'),
    '# Ideia do backup\n'
  );
  assert.equal(
    await readFile(path.join(targetRoot, 'projetos/alfa/notas/local.md'), 'utf8'),
    '# Nota local\n'
  );
});

test('replace remove .md/.json ausentes e preserva anexos', async (t) => {
  const base = await mkdtemp(path.join(tmpdir(), 'nebula-backup-'));
  const sourceRoot = path.join(base, 'source');
  const targetRoot = path.join(base, 'target');
  const source = await createStore(t, sourceRoot);
  const target = await createStore(t, targetRoot);

  await write(sourceRoot, 'settings.json', '{"version":1,"theme":"green"}\n');
  await write(sourceRoot, 'projetos/beta/notas/nova.md', '# Nova\n');
  const { bytes } = await createWorkspaceBackup(source.store, source.journal);

  await write(targetRoot, 'settings.json', '{"version":1,"theme":"dark"}\n');
  await write(targetRoot, 'projetos/antigo/notas/velha.md', '# Velha\n');
  await write(targetRoot, 'projetos/antigo/anexos/foto.png', new Uint8Array([9, 8, 7]));
  await target.journal.reconcile();

  const summary = await restoreWorkspaceBackup(
    target.store,
    target.journal,
    bytes,
    'replace' satisfies BackupImportMode
  );
  assert.equal(summary.mode, 'replace');
  assert.equal(summary.filesRemoved, 1);
  assert.equal(summary.filesAdded, 1);
  assert.equal(summary.filesUpdated, 1);
  assert.equal(await exists(path.join(targetRoot, 'projetos/antigo/notas/velha.md')), false);
  assert.equal(await exists(path.join(targetRoot, 'projetos/beta/notas/nova.md')), true);
  assert.equal(await exists(path.join(targetRoot, 'projetos/antigo/anexos/foto.png')), true);
});

test('rejeita zip-slip, entradas inesperadas e manifesto ausente sem alterar o workspace', async (t) => {
  const base = await mkdtemp(path.join(tmpdir(), 'nebula-backup-'));
  const root = path.join(base, 'workspace');
  const outside = path.join(base, 'fora.md');
  const { store, journal } = await createStore(t, root);
  await write(root, 'settings.json', '{"version":1,"theme":"dark"}\n');
  await write(root, 'projetos/alfa/notas/ideia.md', '# Original\n');

  const malicious = makeArchive({
    'workspace/../fora.md': '# Invasão\n',
    'workspace/settings.json': '{"version":1,"theme":"red"}\n'
  });
  await assert.rejects(
    () => restoreWorkspaceBackup(store, journal, malicious, 'replace'),
    (error: unknown) => error instanceof WorkspaceError && error.code === 'invalid_request'
  );
  assert.equal(await exists(outside), false);
  assert.equal(await readFile(path.join(root, 'settings.json'), 'utf8'), '{"version":1,"theme":"dark"}\n');
  assert.equal(
    await readFile(path.join(root, 'projetos/alfa/notas/ideia.md'), 'utf8'),
    '# Original\n'
  );

  for (const invalid of [
    makeArchive({ 'workspace/settings.json': '{}\n' }, false),
    makeArchive({ 'fora.md': '# Raiz\n' }),
    makeArchive({ 'workspace/.nebula/sync.json': '{}\n' }),
    makeArchive({ 'workspace/projetos/alfa/anexos/foto.png': 'png' })
  ]) {
    assert.throws(
      () => parseWorkspaceBackupArchive(invalid),
      (error: unknown) => error instanceof WorkspaceError && error.code === 'invalid_request'
    );
  }
});
