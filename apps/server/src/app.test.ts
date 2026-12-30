import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import type { Hono } from 'hono';
import {
  MAX_ATTACHMENT_BYTES,
  MAX_TEXT_FILE_BYTES,
  type ApiErrorBody,
  type HealthResponse,
  type ListFilesResponse,
  type ReadFileResponse
} from '@nebula/shared';
import { createApp } from './app';
import { FileStore } from './file-store';
import { SyncJournal, type SyncJournalOptions } from './sync-journal';
import { appWithDefaultBearer } from './test-helpers';

interface Fixture {
  app: Hono;
  workspace: string;
  outside: string;
  journal: SyncJournal;
}

interface FixtureOptions extends SyncJournalOptions {
  accessToken?: string;
  allowedOrigins?: string[];
  authToken?: string;
  autoAuth?: boolean;
  workspaceLabel?: string;
  uiDirectory?: string;
}

async function createFixture(
  t: TestContext,
  options: FixtureOptions = {}
): Promise<Fixture> {
  const base = await mkdtemp(path.join(tmpdir(), 'nebula-server-'));
  const workspace = path.join(base, 'workspace');
  const outside = path.join(base, 'outside');
  await mkdir(outside, { recursive: true });

  const store = await FileStore.create(workspace);
  const journal = await SyncJournal.open(store, {
    ...(options.maxTombstones === undefined ? {} : { maxTombstones: options.maxTombstones }),
    ...(options.tombstoneTtlMs === undefined ? {} : { tombstoneTtlMs: options.tombstoneTtlMs }),
    ...(options.now === undefined ? {} : { now: options.now })
  });
  await journal.reconcile();
  t.after(async () => {
    await rm(base, { recursive: true, force: true });
  });

  const autoAuth = options.accessToken === undefined && options.autoAuth !== false;
  const authToken = options.authToken ?? (autoAuth ? 'test-web-override' : undefined);
  const baseApp = createApp({
    store,
    journal,
    workspaceLabel: options.workspaceLabel ?? 'workspace',
    ...(options.accessToken === undefined ? {} : { accessToken: options.accessToken }),
    ...(options.allowedOrigins === undefined ? {} : { allowedOrigins: options.allowedOrigins }),
    ...(authToken === undefined ? {} : { authToken }),
    ...(options.uiDirectory === undefined ? {} : { uiDirectory: options.uiDirectory })
  });
  const app = autoAuth && authToken !== undefined ? appWithDefaultBearer(baseApp, authToken) : baseApp;

  return { app, workspace, outside, journal };
}

function fileUrl(relativePath: string): string {
  return `/api/file?${new URLSearchParams({ path: relativePath }).toString()}`;
}

function listUrl(directory = ''): string {
  if (directory === '') {
    return '/api/files';
  }
  return `/api/files?${new URLSearchParams({ path: directory }).toString()}`;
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

function putFileWithHeaders(
  app: Hono,
  relativePath: string,
  content: string,
  extraHeaders: Record<string, string>
): Promise<Response> {
  return Promise.resolve(
    app.request(fileUrl(relativePath), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...extraHeaders },
      body: JSON.stringify({ content })
    })
  );
}

function projectUrl(slug: string): string {
  return `/api/project?${new URLSearchParams({ slug }).toString()}`;
}

function deleteProject(app: Hono, slug: string): Promise<Response> {
  return Promise.resolve(app.request(projectUrl(slug), { method: 'DELETE' }));
}

async function createSector(
  app: Hono,
  slug: string,
  name = slug
): Promise<void> {
  const manifest = JSON.stringify({
    version: 1,
    name,
    icon: null,
    color: null,
    theme: null,
    createdAt: '2026-12-22T12:00:00.000Z'
  });
  const response = await putFile(app, `projetos/${slug}/project.json`, manifest);
  assert.equal(response.status, 204);
}

function attachmentUrl(relativePath: string): string {
  return `/api/attachment?${new URLSearchParams({ path: relativePath }).toString()}`;
}

function putAttachment(
  app: Hono,
  relativePath: string,
  bytes: Uint8Array,
  contentType = 'image/png'
): Promise<Response> {
  return Promise.resolve(
    app.request(attachmentUrl(relativePath), {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: bytes
    })
  );
}

function renameFile(app: Hono, relativePath: string, name: string): Promise<Response> {
  return Promise.resolve(
    app.request(fileUrl(relativePath), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    })
  );
}

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

test('expõe health e lista a raiz vazia', async (t) => {
  const { app } = await createFixture(t);

  const healthResponse = await app.request('/api/health');
  assert.equal(healthResponse.status, 200);
  const health = await readJson<HealthResponse>(healthResponse);
  assert.deepEqual(health, { status: 'ok', mode: 'web', workspaceLabel: 'workspace' });

  const listResponse = await app.request(listUrl());
  assert.equal(listResponse.status, 200);
  assert.deepEqual(await readJson<ListFilesResponse>(listResponse), { entries: [] });
});

test('grava, lê, sobrescreve, lista e exclui arquivos .md e .json', async (t) => {
  const { app, workspace } = await createFixture(t);
  const notePath = 'projetos/alfa/notas/ideia.md';
  const settingsPath = 'settings.json';

  assert.equal((await putFile(app, notePath, '# Ideia\n')).status, 204);
  assert.equal((await putFile(app, settingsPath, '{\n  "theme": "dark"\n}\n')).status, 204);
  assert.equal((await putFile(app, notePath, '# Ideia v2\n')).status, 204);

  const readResponse = await app.request(fileUrl(notePath));
  assert.equal(readResponse.status, 200);
  assert.deepEqual(await readJson<ReadFileResponse>(readResponse), {
    content: '# Ideia v2\n'
  });

  const rootList = await readJson<ListFilesResponse>(await app.request(listUrl()));
  assert.deepEqual(
    rootList.entries.map((entry) => [entry.name, entry.kind]),
    [
      ['projetos', 'directory'],
      ['settings.json', 'file']
    ]
  );

  const settingsEntry = rootList.entries[1];
  assert.ok(settingsEntry);
  assert.equal(settingsEntry.size, Buffer.byteLength('{\n  "theme": "dark"\n}\n'));
  assert.ok(!Number.isNaN(Date.parse(settingsEntry.modifiedAt)));

  const notesList = await readJson<ListFilesResponse>(
    await app.request(listUrl('projetos/alfa/notas'))
  );
  assert.deepEqual(
    notesList.entries.map((entry) => entry.path),
    [notePath]
  );

  assert.deepEqual(await readdir(path.join(workspace, 'projetos/alfa/notas')), ['ideia.md']);

  assert.equal(
    (await app.request(fileUrl(notePath), { method: 'DELETE' })).status,
    204
  );

  const missingResponse = await app.request(fileUrl(notePath));
  assert.equal(missingResponse.status, 404);
  const missing = await readJson<ApiErrorBody>(missingResponse);
  assert.equal(missing.error.code, 'not_found');

  assert.equal(
    (await app.request(fileUrl(notePath), { method: 'DELETE' })).status,
    404
  );
});

test('exclui somente a pasta do setor pedido e preserva os demais', async (t) => {
  const { app, workspace, outside } = await createFixture(t);
  await createSector(app, 'alfa', 'Alfa');
  await createSector(app, 'beta', 'Beta');
  assert.equal((await putFile(app, 'projetos/alfa/notas/ideia.md', '# Ideia\n')).status, 204);
  assert.equal(
    (
      await putFile(
        app,
        'projetos/alfa/boards/tarefas.kanban.json',
        '{"id":"k1","title":"Tarefas","columns":[],"cards":{}}'
      )
    ).status,
    204
  );
  await mkdir(path.join(workspace, 'projetos/alfa/anexos'), { recursive: true });
  await writeFile(path.join(workspace, 'projetos/alfa/anexos/foto.png'), 'png');
  await writeFile(path.join(outside, 'segredo.md'), 'segredo');

  const response = await deleteProject(app, 'alfa');
  assert.equal(response.status, 204);
  assert.deepEqual(await readdir(path.join(workspace, 'projetos')), ['beta']);
  assert.equal(
    await readFile(path.join(workspace, 'projetos/beta/project.json'), 'utf8').then(
      (raw) => (JSON.parse(raw) as { name: string }).name
    ),
    'Beta'
  );
  assert.equal(await readFile(path.join(outside, 'segredo.md'), 'utf8'), 'segredo');

  const missing = await deleteProject(app, 'alfa');
  assert.equal(missing.status, 404);
  assert.equal((await readJson<ApiErrorBody>(missing)).error.code, 'not_found');
});

test('impede excluir o último setor, inclusive com pedidos concorrentes', async (t) => {
  const { app, workspace } = await createFixture(t);
  await createSector(app, 'alfa', 'Alfa');

  const last = await deleteProject(app, 'alfa');
  assert.equal(last.status, 409);
  assert.equal((await readJson<ApiErrorBody>(last)).error.code, 'conflict');
  assert.deepEqual(await readdir(path.join(workspace, 'projetos')), ['alfa']);

  await createSector(app, 'beta', 'Beta');
  const responses = await Promise.all([
    deleteProject(app, 'alfa'),
    deleteProject(app, 'beta')
  ]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [204, 409]);
  assert.equal((await readdir(path.join(workspace, 'projetos'))).length, 1);
});

test('rejeita slugs inválidos, pastas sem manifesto e alvos simbólicos', async (t) => {
  const { app, workspace, outside } = await createFixture(t);
  await createSector(app, 'alfa', 'Alfa');
  await createSector(app, 'beta', 'Beta');

  for (const slug of ['', '../fora', 'alfa/notas', 'Alfa', '.oculto', 'alfa\\beta']) {
    const response = await deleteProject(app, slug);
    assert.equal(response.status, 400, `esperava 400 para "${slug}"`);
    assert.equal((await readJson<ApiErrorBody>(response)).error.code, 'invalid_path');
  }

  await mkdir(path.join(workspace, 'projetos/solto'));
  const stray = await deleteProject(app, 'solto');
  assert.equal(stray.status, 400);
  assert.equal((await readJson<ApiErrorBody>(stray)).error.code, 'invalid_path');
  assert.deepEqual(await readdir(path.join(workspace, 'projetos/solto')), []);

  const outsideSector = path.join(outside, 'externo');
  await mkdir(outsideSector, { recursive: true });
  await writeFile(
    path.join(outsideSector, 'project.json'),
    JSON.stringify({ version: 1, name: 'Externo', createdAt: '2026-12-22T12:00:00.000Z' })
  );
  await symlink(outsideSector, path.join(workspace, 'projetos/link'));
  const symlinkTarget = await deleteProject(app, 'link');
  assert.equal(symlinkTarget.status, 400);
  assert.equal((await readJson<ApiErrorBody>(symlinkTarget)).error.code, 'invalid_path');
  assert.equal(await readFile(path.join(outsideSector, 'project.json'), 'utf8').then(Boolean), true);

  assert.equal((await deleteProject(app, 'alfa')).status, 204);
  await rm(path.join(workspace, 'projetos'), { recursive: true, force: true });
  await symlink(outside, path.join(workspace, 'projetos'));
  const symlinkRoot = await deleteProject(app, 'externo');
  assert.equal(symlinkRoot.status, 400);
  assert.equal((await readJson<ApiErrorBody>(symlinkRoot)).error.code, 'invalid_path');
  assert.equal(await readFile(path.join(outsideSector, 'project.json'), 'utf8').then(Boolean), true);
});

test('aceita extensões suportadas sem diferenciar maiúsculas e rejeita as demais', async (t) => {
  const { app, workspace } = await createFixture(t);

  assert.equal((await putFile(app, 'NOTAS.MD', '# Maiúsculas\n')).status, 204);

  for (const unsupported of ['notas.txt', 'dados.yaml', 'imagem.png', 'sem-extensao']) {
    const putResponse = await putFile(app, unsupported, 'conteúdo');
    assert.equal(putResponse.status, 400);
    const putError = await readJson<ApiErrorBody>(putResponse);
    assert.equal(putError.error.code, 'unsupported_file');

    const getResponse = await app.request(fileUrl(unsupported));
    assert.equal(getResponse.status, 400);
    assert.equal((await readJson<ApiErrorBody>(getResponse)).error.code, 'unsupported_file');

    const deleteResponse = await app.request(fileUrl(unsupported), { method: 'DELETE' });
    assert.equal(deleteResponse.status, 400);
    assert.equal((await readJson<ApiErrorBody>(deleteResponse)).error.code, 'unsupported_file');
  }

  const entries = (await readdir(workspace)).filter((name) => name !== '.nebula');
  assert.deepEqual(entries, ['NOTAS.MD']);
});

test('grava e lê anexos binários apenas em projetos/<slug>/anexos', async (t) => {
  const { app } = await createFixture(t);
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const imagePath = 'projetos/alfa/anexos/foto.png';

  assert.equal((await putAttachment(app, imagePath, pngBytes)).status, 204);

  const readResponse = await app.request(attachmentUrl(imagePath));
  assert.equal(readResponse.status, 200);
  assert.equal(readResponse.headers.get('content-type'), 'image/png');
  assert.deepEqual(new Uint8Array(await readResponse.arrayBuffer()), pngBytes);

  const list = await readJson<ListFilesResponse>(
    await app.request(listUrl('projetos/alfa/anexos'))
  );
  assert.deepEqual(
    list.entries.map((entry) => [entry.path, entry.size]),
    [[imagePath, pngBytes.byteLength]]
  );

  const outsideAnexos = await putAttachment(app, 'projetos/alfa/notas/foto.png', pngBytes);
  assert.equal(outsideAnexos.status, 400);
  assert.equal((await readJson<ApiErrorBody>(outsideAnexos)).error.code, 'invalid_path');

  for (const unsupported of [
    'projetos/alfa/anexos/vetor.svg',
    'projetos/alfa/anexos/script.js',
    'projetos/alfa/anexos/sem-extensao'
  ]) {
    const response = await putAttachment(app, unsupported, pngBytes);
    assert.equal(response.status, 400);
    assert.equal((await readJson<ApiErrorBody>(response)).error.code, 'unsupported_file');
  }

  const empty = await putAttachment(app, 'projetos/alfa/anexos/vazio.webp', new Uint8Array());
  assert.equal(empty.status, 400);
  assert.equal((await readJson<ApiErrorBody>(empty)).error.code, 'invalid_request');

  const tooLarge = await putAttachment(
    app,
    'projetos/alfa/anexos/grande.png',
    new Uint8Array(MAX_ATTACHMENT_BYTES + 1)
  );
  assert.equal(tooLarge.status, 413);
  assert.equal((await readJson<ApiErrorBody>(tooLarge)).error.code, 'payload_too_large');
});

test('rejeita path traversal, caminhos absolutos e formatos inválidos', async (t) => {
  const { app, workspace, outside } = await createFixture(t);
  const invalidPaths = [
    '../fora.md',
    '../../fora.md',
    'notas/../../fora.md',
    '/etc/passwd',
    'notas\\arquivo.md',
    'notas//arquivo.md',
    './notas.md',
    'notas/',
    'C:\\temp\\notas.md',
    'notas/arquivo.md\u0000.txt'
  ];

  for (const invalidPath of invalidPaths) {
    const putResponse = await putFile(app, invalidPath, 'conteúdo');
    assert.equal(putResponse.status, 400, `PUT deveria rejeitar "${invalidPath}"`);
    assert.equal((await readJson<ApiErrorBody>(putResponse)).error.code, 'invalid_path');

    const getResponse = await app.request(fileUrl(invalidPath));
    assert.equal(getResponse.status, 400, `GET deveria rejeitar "${invalidPath}"`);
    assert.equal((await readJson<ApiErrorBody>(getResponse)).error.code, 'invalid_path');
  }

  const listTraversal = await app.request(listUrl('../'));
  assert.equal(listTraversal.status, 400);
  assert.equal((await readJson<ApiErrorBody>(listTraversal)).error.code, 'invalid_path');

  const missingPath = await app.request('/api/file');
  assert.equal(missingPath.status, 400);
  assert.equal((await readJson<ApiErrorBody>(missingPath)).error.code, 'invalid_path');

  assert.deepEqual((await readdir(workspace)).filter((name) => name !== '.nebula'), []);
  assert.deepEqual(await readdir(outside), []);
});

test('valida o corpo JSON da escrita', async (t) => {
  const { app } = await createFixture(t);
  const url = fileUrl('notas.json');

  const withoutBody = await app.request(url, { method: 'PUT' });
  assert.equal(withoutBody.status, 400);
  assert.equal((await readJson<ApiErrorBody>(withoutBody)).error.code, 'invalid_request');

  const malformed = await app.request(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: '{ inválido'
  });
  assert.equal(malformed.status, 400);
  assert.equal((await readJson<ApiErrorBody>(malformed)).error.code, 'invalid_request');

  const wrongShape = await app.request(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: 42 })
  });
  assert.equal(wrongShape.status, 400);
  assert.equal((await readJson<ApiErrorBody>(wrongShape)).error.code, 'invalid_request');
});

test('bloqueia leitura e escrita através de links simbólicos e os omite da listagem', async (t) => {
  const { app, workspace, outside } = await createFixture(t);

  await writeFile(path.join(outside, 'segredo.md'), 'segredo');
  await symlink(outside, path.join(workspace, 'atalho'));
  await symlink(path.join(outside, 'segredo.md'), path.join(workspace, 'link.md'));

  const readViaDirectory = await app.request(fileUrl('atalho/segredo.md'));
  assert.equal(readViaDirectory.status, 400);
  assert.equal((await readJson<ApiErrorBody>(readViaDirectory)).error.code, 'invalid_path');

  const readViaFile = await app.request(fileUrl('link.md'));
  assert.equal(readViaFile.status, 400);
  assert.equal((await readJson<ApiErrorBody>(readViaFile)).error.code, 'invalid_path');

  const writeViaDirectory = await putFile(app, 'atalho/novo.md', 'invasão');
  assert.equal(writeViaDirectory.status, 400);
  assert.equal((await readJson<ApiErrorBody>(writeViaDirectory)).error.code, 'invalid_path');

  const overwriteViaFile = await putFile(app, 'link.md', 'invasão');
  assert.equal(overwriteViaFile.status, 400);
  assert.equal((await readJson<ApiErrorBody>(overwriteViaFile)).error.code, 'invalid_path');

  await assert.rejects(() => readFile(path.join(outside, 'novo.md'), 'utf8'), /ENOENT/);
  assert.equal(await readFile(path.join(outside, 'segredo.md'), 'utf8'), 'segredo');

  const list = await readJson<ListFilesResponse>(await app.request(listUrl()));
  assert.deepEqual(list.entries, []);
});

function directoryUrl(relativePath: string): string {
  return `/api/directory?${new URLSearchParams({ path: relativePath }).toString()}`;
}

function putDirectory(app: Hono, relativePath: string): Promise<Response> {
  return Promise.resolve(app.request(directoryUrl(relativePath), { method: 'PUT' }));
}

test('cria diretórios vazios de forma idempotente e com intermediários', async (t) => {
  const { app, workspace } = await createFixture(t);

  const first = await putDirectory(app, 'projetos/meu-projeto/notas');
  assert.equal(first.status, 204);
  const second = await putDirectory(app, 'projetos/meu-projeto/notas');
  assert.equal(second.status, 204);

  await putDirectory(app, 'projetos/meu-projeto/anexos');
  await putDirectory(app, 'projetos/meu-projeto/boards');
  await putDirectory(app, 'projetos/meu-projeto/grafos');

  assert.deepEqual((await readdir(path.join(workspace, 'projetos', 'meu-projeto'))).sort(), [
    'anexos',
    'boards',
    'grafos',
    'notas'
  ]);

  const listed = await readJson<ListFilesResponse>(await app.request(listUrl('projetos/meu-projeto/notas')));
  assert.deepEqual(listed.entries, []);
});

test('rejeita diretórios com caminhos inválidos, arquivos existentes e links simbólicos', async (t) => {
  const { app, workspace, outside } = await createFixture(t);
  await writeFile(path.join(workspace, 'arquivo.json'), '{}');
  await symlink(outside, path.join(workspace, 'atalho'));

  for (const invalidPath of ['', '../fora', '/absoluto', 'pasta\\sub', 'pasta//sub']) {
    const response = await putDirectory(app, invalidPath);
    assert.equal(response.status, 400, `esperava 400 para "${invalidPath}"`);
    assert.equal((await readJson<ApiErrorBody>(response)).error.code, 'invalid_path');
  }

  const missingParam = await app.request('/api/directory', { method: 'PUT' });
  assert.equal(missingParam.status, 400);
  assert.equal((await readJson<ApiErrorBody>(missingParam)).error.code, 'invalid_path');

  const overFile = await putDirectory(app, 'arquivo.json');
  assert.equal(overFile.status, 400);
  assert.equal((await readJson<ApiErrorBody>(overFile)).error.code, 'invalid_path');

  const viaSymlink = await putDirectory(app, 'atalho/novo-directorio');
  assert.equal(viaSymlink.status, 400);
  assert.equal((await readJson<ApiErrorBody>(viaSymlink)).error.code, 'invalid_path');
  await assert.rejects(() => readdir(path.join(outside, 'novo-directorio')), /ENOENT/);
});

test('não trata diretórios como arquivos .md', async (t) => {
  const { app, workspace } = await createFixture(t);
  await mkdir(path.join(workspace, 'pasta.md'));

  const readResponse = await app.request(fileUrl('pasta.md'));
  assert.equal(readResponse.status, 400);
  assert.equal((await readJson<ApiErrorBody>(readResponse)).error.code, 'invalid_path');

  const deleteResponse = await app.request(fileUrl('pasta.md'), { method: 'DELETE' });
  assert.equal(deleteResponse.status, 400);
  assert.equal((await readJson<ApiErrorBody>(deleteResponse)).error.code, 'invalid_path');

  const writeResponse = await putFile(app, 'pasta.md', 'conteúdo');
  assert.equal(writeResponse.status, 400);
  assert.equal((await readJson<ApiErrorBody>(writeResponse)).error.code, 'invalid_path');

  assert.deepEqual((await readdir(workspace)).filter((name) => name !== '.nebula'), ['pasta.md']);
});

test('renomeia notas e artefatos JSON na mesma pasta preservando o conteúdo', async (t) => {
  const { app, workspace } = await createFixture(t);
  const notePath = 'projetos/alfa/notas/ideia.md';
  const kanbanPath = 'projetos/alfa/boards/tarefas.kanban.json';
  const boardPath = 'projetos/alfa/boards/mapa.board.json';
  const kanbanContent = '{\n  "id": "k1",\n  "title": "Tarefas",\n  "columns": [],\n  "cards": {}\n}\n';
  const boardContent = '{\n  "id": "b1",\n  "title": "Mapa",\n  "width": 1920,\n  "height": 1080,\n  "blocks": [],\n  "edges": []\n}\n';

  assert.equal((await putFile(app, notePath, '# Ideia\n')).status, 204);
  assert.equal((await putFile(app, kanbanPath, kanbanContent)).status, 204);
  assert.equal((await putFile(app, boardPath, boardContent)).status, 204);

  const newNotePath = 'projetos/alfa/notas/nova-ideia.md';
  const newKanbanPath = 'projetos/alfa/boards/backlog.kanban.json';
  const newBoardPath = 'projetos/alfa/boards/novo-mapa.board.json';

  assert.equal((await renameFile(app, notePath, 'nova-ideia.md')).status, 204);
  assert.equal((await renameFile(app, kanbanPath, 'backlog.kanban.json')).status, 204);
  assert.equal((await renameFile(app, boardPath, 'novo-mapa.board.json')).status, 204);

  for (const [oldPath, newPath, content] of [
    [notePath, newNotePath, '# Ideia\n'],
    [kanbanPath, newKanbanPath, kanbanContent],
    [boardPath, newBoardPath, boardContent]
  ] as const) {
    assert.equal((await app.request(fileUrl(oldPath))).status, 404);
    const readResponse = await app.request(fileUrl(newPath));
    assert.equal(readResponse.status, 200);
    assert.deepEqual(await readJson<ReadFileResponse>(readResponse), { content });
  }

  assert.deepEqual(await readdir(path.join(workspace, 'projetos/alfa/notas')), ['nova-ideia.md']);
  assert.deepEqual(
    (await readdir(path.join(workspace, 'projetos/alfa/boards'))).sort(),
    ['backlog.kanban.json', 'novo-mapa.board.json']
  );
});

test('rejeita nomes inválidos, travessia e destinos existentes no rename', async (t) => {
  const { app, workspace, outside } = await createFixture(t);
  const notePath = 'projetos/alfa/notas/ideia.md';
  const otherPath = 'projetos/alfa/notas/outra.md';

  assert.equal((await putFile(app, notePath, '# Ideia\n')).status, 204);
  assert.equal((await putFile(app, otherPath, '# Outra\n')).status, 204);

  assert.equal((await renameFile(app, notePath, '')).status, 400);
  for (const invalidName of [
    '../fora.md',
    'sub/novo.md',
    'sub\\novo.md',
    ' nome.md ',
    '.',
    '..',
    'novo\u0000.md',
    'CON.md',
    'aux.md',
    'arquivo:.md',
    'arquivo.md.',
    'arquivo.md '
  ]) {
    const response = await renameFile(app, notePath, invalidName);
    assert.equal(response.status, 400, `esperava 400 para "${invalidName}"`);
    const body = await readJson<ApiErrorBody>(response);
    assert.equal(body.error.code, 'invalid_path');
  }

  const unsupportedName = await renameFile(app, notePath, 'novo.txt');
  assert.equal(unsupportedName.status, 400);
  assert.equal((await readJson<ApiErrorBody>(unsupportedName)).error.code, 'unsupported_file');

  const invalidSource = await renameFile(app, '../fora.md', 'novo.md');
  assert.equal(invalidSource.status, 400);
  assert.equal((await readJson<ApiErrorBody>(invalidSource)).error.code, 'invalid_path');

  const wrongBody = await app.request(fileUrl(notePath), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 42 })
  });
  assert.equal(wrongBody.status, 400);
  assert.equal((await readJson<ApiErrorBody>(wrongBody)).error.code, 'invalid_request');

  const conflict = await renameFile(app, notePath, 'outra.md');
  assert.equal(conflict.status, 409);
  assert.equal((await readJson<ApiErrorBody>(conflict)).error.code, 'conflict');
  assert.equal(await readFile(path.join(workspace, notePath), 'utf8'), '# Ideia\n');
  assert.equal(await readFile(path.join(workspace, otherPath), 'utf8'), '# Outra\n');

  const missing = await renameFile(app, 'projetos/alfa/notas/nao-existe.md', 'novo.md');
  assert.equal(missing.status, 404);
  assert.equal((await readJson<ApiErrorBody>(missing)).error.code, 'not_found');

  await writeFile(path.join(outside, 'segredo.md'), 'segredo');
  await mkdir(path.join(workspace, 'projetos/alfa/notas'), { recursive: true });
  await symlink(path.join(outside, 'segredo.md'), path.join(workspace, 'projetos/alfa/notas/link.md'));
  const symlinkResponse = await renameFile(app, 'projetos/alfa/notas/link.md', 'novo.md');
  assert.equal(symlinkResponse.status, 400);
  assert.equal((await readJson<ApiErrorBody>(symlinkResponse)).error.code, 'invalid_path');
  assert.equal(await readFile(path.join(outside, 'segredo.md'), 'utf8'), 'segredo');
});

test('modo desktop exige token válido em todas as rotas da API', async (t) => {
  const token = 'token-desktop-de-teste-1234567890';
  const { app, workspace } = await createFixture(t, {
    accessToken: token,
    allowedOrigins: ['tauri://localhost']
  });

  for (const path of ['/api/health', listUrl(), '/api/rota-inexistente']) {
    const missing = await app.request(path);
    assert.equal(missing.status, 401, `expected 401 without token for ${path}`);
    assert.equal((await readJson<ApiErrorBody>(missing)).error.code, 'unavailable');

    const wrong = await app.request(path, { headers: { Authorization: 'Bearer token-errado' } });
    assert.equal(wrong.status, 401, `expected 401 with wrong token for ${path}`);
  }

  const health = await app.request('/api/health', {
    headers: { Authorization: `Bearer ${token}`, Origin: 'tauri://localhost' }
  });
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('access-control-allow-origin'), 'tauri://localhost');
  assert.deepEqual(await readJson<HealthResponse>(health), {
    status: 'ok',
    mode: 'desktop',
    workspaceLabel: 'workspace'
  });

  const write = await putFileWithHeaders(app, 'notas/desktop.md', '# Desktop\n', {
    Authorization: `Bearer ${token}`,
    Origin: 'tauri://localhost'
  });
  assert.equal(write.status, 204);
  assert.equal(await readFile(path.join(workspace, 'notas/desktop.md'), 'utf8'), '# Desktop\n');
});

test('modo desktop restringe CORS às origens permitidas e responde ao preflight', async (t) => {
  const token = 'token-desktop-de-teste-1234567890';
  const { app } = await createFixture(t, {
    accessToken: token,
    allowedOrigins: ['tauri://localhost', 'http://localhost:5173']
  });

  const preflight = await app.request('/api/file?path=notas%2Fteste.md', {
    method: 'OPTIONS',
    headers: {
      Origin: 'tauri://localhost',
      'Access-Control-Request-Method': 'PUT',
      'Access-Control-Request-Headers': 'authorization, content-type'
    }
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'tauri://localhost');
  assert.match(preflight.headers.get('access-control-allow-methods') ?? '', /PUT/);
  assert.match(preflight.headers.get('access-control-allow-headers') ?? '', /Authorization/i);

  const disallowedPreflight = await app.request('/api/file?path=notas%2Fteste.md', {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://exemplo.invalido',
      'Access-Control-Request-Method': 'PUT'
    }
  });
  assert.equal(disallowedPreflight.status, 403);
  assert.equal(disallowedPreflight.headers.get('access-control-allow-origin'), null);

  const disallowedRead = await app.request('/api/health', {
    headers: { Authorization: `Bearer ${token}`, Origin: 'https://exemplo.invalido' }
  });
  assert.equal(disallowedRead.status, 403);
  assert.equal(disallowedRead.headers.get('access-control-allow-origin'), null);

  const devOrigin = await app.request('/api/health', {
    headers: { Authorization: `Bearer ${token}`, Origin: 'http://localhost:5173' }
  });
  assert.equal(devOrigin.status, 200);
  assert.equal(devOrigin.headers.get('access-control-allow-origin'), 'http://localhost:5173');

  const wildcardRead = await app.request('/api/health', {
    headers: { Authorization: `Bearer ${token}`, Origin: 'http://localhost:5173.evil.test' }
  });
  assert.equal(wildcardRead.status, 403);
});

test('modo desktop mantém a validação de caminhos e não cria fallback sem token', async (t) => {
  const token = 'token-desktop-de-teste-1234567890';
  const { app, workspace, outside } = await createFixture(t, {
    accessToken: token,
    allowedOrigins: ['tauri://localhost']
  });
  const auth = { Authorization: `Bearer ${token}`, Origin: 'tauri://localhost' };

  const traversal = await putFileWithHeaders(app, '../fora.md', 'invasão', auth);
  assert.equal(traversal.status, 400);
  assert.equal(traversal.headers.get('access-control-allow-origin'), 'tauri://localhost');
  assert.equal((await readJson<ApiErrorBody>(traversal)).error.code, 'invalid_path');
  assert.deepEqual(await readdir(outside), []);
  assert.deepEqual((await readdir(workspace)).filter((name) => name !== '.nebula'), []);
});


test('modo web aceita Bearer de override, rejeita Basic e mantém health público', async (t) => {
  const token = 'token-web-de-teste-1234567890';
  const { app, workspace } = await createFixture(t, {
    authToken: token,
    autoAuth: false
  });

  const health = await app.request('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('cache-control'), 'no-store');
  const healthBody = await readJson<HealthResponse>(health);
  assert.deepEqual(healthBody, { status: 'ok', mode: 'web', workspaceLabel: 'workspace' });
  assert.equal(JSON.stringify(healthBody).includes(workspace), false);

  const missing = await app.request(listUrl());
  assert.equal(missing.status, 401);
  assert.equal(missing.headers.get('www-authenticate'), null);
  assert.equal((await readJson<ApiErrorBody>(missing)).error.code, 'unauthorized');

  const statusUnauthenticated = await app.request('/api/auth/status');
  assert.equal(statusUnauthenticated.status, 200);
  assert.deepEqual(await statusUnauthenticated.json(), {
    setupRequired: true,
    authenticated: false,
    authMode: 'token'
  });
  const statusBearer = await app.request('/api/auth/status', {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(((await statusBearer.json()) as { authenticated: boolean }).authenticated, true);

  const bearer = await app.request(listUrl(), {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(bearer.status, 200);

  for (const authorization of [
    'Bearer token-errado',
    `Basic ${Buffer.from(`qualquer-usuario:${token}`).toString('base64')}`,
    'Basic !!!',
    'Digest abc'
  ]) {
    const response = await app.request(listUrl(), { headers: { Authorization: authorization } });
    assert.equal(response.status, 401, `esperava 401 para "${authorization}"`);
    assert.equal(response.headers.get('www-authenticate'), null);
  }

  const unknown = await app.request('/api/rota-inexistente');
  assert.equal(unknown.status, 401);
  const unknownAuthorized = await app.request('/api/rota-inexistente', {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(unknownAuthorized.status, 404);
  assert.equal(unknownAuthorized.headers.get('www-authenticate'), null);
});

test('modo web publica a SPA sem capturar /api nem arquivos ausentes', async (t) => {
  const uiDirectory = await mkdtemp(path.join(tmpdir(), 'nebula-ui-'));
  t.after(async () => {
    await rm(uiDirectory, { recursive: true, force: true });
  });
  await mkdir(path.join(uiDirectory, '_app/immutable'), { recursive: true });
  const indexHtml = '<!doctype html><div id="app">Nebula</div><script src="/_app/immutable/app.js"></script>';
  await writeFile(path.join(uiDirectory, 'index.html'), indexHtml);
  await writeFile(path.join(uiDirectory, '_app/immutable/app.js'), 'console.log("nebula");');

  const { app, outside } = await createFixture(t, { uiDirectory });
  await writeFile(path.join(outside, 'segredo.txt'), 'segredo');

  const root = await app.request('/');
  assert.equal(root.status, 200);
  assert.match(root.headers.get('content-type') ?? '', /^text\/html/);
  assert.equal(root.headers.get('cache-control'), 'no-cache');
  assert.equal(root.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(await root.text(), indexHtml);

  const navigation = await app.request('/projetos/alfa/notas', {
    headers: { Accept: 'text/html,application/xhtml+xml' }
  });
  assert.equal(navigation.status, 200);
  assert.equal(await navigation.text(), indexHtml);

  const head = await app.request('/projetos/alfa', {
    method: 'HEAD',
    headers: { Accept: 'text/html' }
  });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-length'), String(Buffer.byteLength(indexHtml)));
  assert.equal((await head.arrayBuffer()).byteLength, 0);

  const asset = await app.request('/_app/immutable/app.js');
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('content-type') ?? '', /javascript/);
  assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(await asset.text(), 'console.log("nebula");');

  const missingAsset = await app.request('/_app/immutable/ausente.js');
  assert.equal(missingAsset.status, 404);
  assert.equal((await readJson<ApiErrorBody>(missingAsset)).error.code, 'not_found');

  const nonNavigation = await app.request('/rota-sem-extensao', {
    headers: { Accept: 'application/json' }
  });
  assert.equal(nonNavigation.status, 404);

  const unknownApi = await app.request('/api/rota-inexistente');
  assert.equal(unknownApi.status, 404);
  assert.equal((await readJson<ApiErrorBody>(unknownApi)).error.code, 'not_found');

  const postNavigation = await app.request('/projetos', { method: 'POST' });
  assert.equal(postNavigation.status, 404);
  assert.equal((await readJson<ApiErrorBody>(postNavigation)).error.code, 'not_found');

  for (const traversal of ['/%2e%2e/segredo.txt', '/..%2fsegredo.txt', '/%2e%2e%2fsegredo.txt']) {
    const response = await app.request(traversal);
    assert.equal(response.status, 404, `esperava 404 para "${traversal}"`);
    assert.equal((await response.text()).includes('segredo'), false);
  }
});

test('limita o tamanho de escritas de texto e reserva .nebula', async (t) => {
  const { app, workspace } = await createFixture(t);

  const oversized = await putFile(app, 'notas/grande.md', 'x'.repeat(MAX_TEXT_FILE_BYTES + 1));
  assert.equal(oversized.status, 413);
  assert.equal((await readJson<ApiErrorBody>(oversized)).error.code, 'payload_too_large');
  await assert.rejects(() => readFile(path.join(workspace, 'notas/grande.md'), 'utf8'), /ENOENT/);

  for (const reserved of [
    '.nebula/sync.json',
    '.nebula',
    'projetos/alfa/.nebula/nota.md',
    '.nebula/../settings.json'
  ]) {
    const putResponse = await putFile(app, reserved, '{}');
    assert.equal(putResponse.status, 400, `PUT deveria rejeitar "${reserved}"`);
    assert.equal((await readJson<ApiErrorBody>(putResponse)).error.code, 'invalid_path');
  }

  const listReserved = await app.request(listUrl('.nebula'));
  assert.equal(listReserved.status, 400);
  assert.equal((await readJson<ApiErrorBody>(listReserved)).error.code, 'invalid_path');

  const rootList = await readJson<ListFilesResponse>(await app.request(listUrl()));
  assert.equal(rootList.entries.some((entry) => entry.name === '.nebula'), false);
});

test('exporta e importa backup por rotas autenticadas com merge e replace', async (t) => {
  const token = 'segredo-backup';
  const auth = { Authorization: `Bearer ${token}` };
  const { app } = await createFixture(t, { authToken: token, autoAuth: false });
  const notePath = 'projetos/alfa/notas/ideia.md';

  assert.equal((await putFileWithHeaders(app, notePath, '# Ideia original\n', auth)).status, 204);
  assert.equal((await putFileWithHeaders(app, 'settings.json', '{"version":1}\n', auth)).status, 204);

  const unauthorized = await app.request('/api/backup/export');
  assert.equal(unauthorized.status, 401);

  const exportResponse = await app.request('/api/backup/export', { headers: auth });
  assert.equal(exportResponse.status, 200);
  assert.equal(exportResponse.headers.get('content-type'), 'application/zip');
  assert.match(
    exportResponse.headers.get('content-disposition') ?? '',
    /attachment; filename="nebula-backup-\d{4}-\d{2}-\d{2}\.zip"/
  );
  const archive = new Uint8Array(await exportResponse.arrayBuffer());
  assert.ok(archive.byteLength > 0);

  const deleteResponse = await app.request(fileUrl(notePath), { method: 'DELETE', headers: auth });
  assert.equal(deleteResponse.status, 204);
  assert.equal(
    (await putFileWithHeaders(app, 'projetos/alfa/notas/local.md', '# Local\n', auth)).status,
    204
  );

  const importRequest = (mode: string, body: Uint8Array) =>
    app.request(`/api/backup/import?${new URLSearchParams({ mode }).toString()}`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/zip' },
      body
    });

  assert.equal((await app.request('/api/backup/import?mode=merge', { method: 'POST', body: archive })).status, 401);
  assert.equal((await importRequest('invalido', archive)).status, 400);

  const mergeResponse = await importRequest('merge', archive);
  assert.equal(mergeResponse.status, 200);
  const mergeSummary = await readJson<{
    mode: string;
    filesAdded: number;
    filesUpdated: number;
    filesRemoved: number;
  }>(mergeResponse);
  assert.equal(mergeSummary.mode, 'merge');
  assert.equal(mergeSummary.filesAdded, 1);
  assert.equal(mergeSummary.filesRemoved, 0);
  assert.equal(
    (await app.request(fileUrl(notePath), { headers: auth })).status,
    200
  );
  assert.equal(
    (await app.request(fileUrl('projetos/alfa/notas/local.md'), { headers: auth })).status,
    200
  );

  const replaceResponse = await importRequest('replace', archive);
  assert.equal(replaceResponse.status, 200);
  const replaceSummary = await readJson<{ filesRemoved: number }>(replaceResponse);
  assert.equal(replaceSummary.filesRemoved, 1);
  assert.equal(
    (await app.request(fileUrl('projetos/alfa/notas/local.md'), { headers: auth })).status,
    404
  );
});
