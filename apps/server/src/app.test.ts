import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import type { Hono } from 'hono';
import type {
  ApiErrorBody,
  HealthResponse,
  ListFilesResponse,
  ReadFileResponse
} from '@nebula/shared';
import { createApp } from './app';
import { FileStore } from './file-store';

interface Fixture {
  app: Hono;
  workspace: string;
  outside: string;
}

async function createFixture(t: TestContext): Promise<Fixture> {
  const base = await mkdtemp(path.join(tmpdir(), 'nebula-server-'));
  const workspace = path.join(base, 'workspace');
  const outside = path.join(base, 'outside');
  await mkdir(outside, { recursive: true });

  const store = await FileStore.create(workspace);
  t.after(async () => {
    await rm(base, { recursive: true, force: true });
  });

  return { app: createApp({ store }), workspace, outside };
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

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

test('expõe health e lista a raiz vazia', async (t) => {
  const { app, workspace } = await createFixture(t);

  const healthResponse = await app.request('/api/health');
  assert.equal(healthResponse.status, 200);
  const health = await readJson<HealthResponse>(healthResponse);
  assert.deepEqual(health, { status: 'ok', workspace: await realpath(workspace) });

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

  const entries = await readdir(workspace);
  assert.deepEqual(entries, ['NOTAS.MD']);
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

  assert.deepEqual(await readdir(workspace), []);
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

test('cria directórios vazios de forma idempotente e com intermediários', async (t) => {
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

test('rejeita directórios com caminhos inválidos, ficheiros existentes e links simbólicos', async (t) => {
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

  assert.deepEqual(await readdir(workspace), ['pasta.md']);
});
