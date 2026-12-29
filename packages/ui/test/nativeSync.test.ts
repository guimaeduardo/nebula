import assert from 'node:assert/strict';
import test from 'node:test';
import { createNativeSyncCommands, type TauriInvoke } from '../src/lib/native-sync/commands.ts';
import {
  isNativeSyncConfigured,
  loadNativeSyncConfig,
  nativeSyncStorageKey,
  parseNativeSyncConfig,
  saveNativeSyncConfig
} from '../src/lib/native-sync/config.ts';
import {
  classifyNativeSyncError,
  sanitizeNativeSyncError
} from '../src/lib/native-sync/errors.ts';

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    }
  };
}

test('configuração de sync é isolada por workspace e tolera JSON inválido', () => {
  const storage = memoryStorage();
  assert.equal(nativeSyncStorageKey('/a').startsWith('nebula.native-sync.v1:'), true);
  assert.notEqual(nativeSyncStorageKey('/a'), nativeSyncStorageKey('/b'));
  assert.deepEqual(loadNativeSyncConfig(storage, '/a'), { serverUrl: '', token: '' });

  const config = { serverUrl: ' https://sync.example.ts.net ', token: ' segredo ' };
  assert.equal(saveNativeSyncConfig(storage, '/a', config), true);
  assert.deepEqual(loadNativeSyncConfig(storage, '/a'), {
    serverUrl: 'https://sync.example.ts.net',
    token: 'segredo'
  });
  assert.deepEqual(loadNativeSyncConfig(storage, '/b'), { serverUrl: '', token: '' });
  assert.equal(isNativeSyncConfigured(loadNativeSyncConfig(storage, '/a')), true);
  assert.equal(isNativeSyncConfigured({ serverUrl: 'http://x', token: '' }), false);

  storage.setItem(nativeSyncStorageKey('/quebrado'), '{inválido');
  assert.deepEqual(loadNativeSyncConfig(storage, '/quebrado'), {
    serverUrl: '',
    token: ''
  });
  assert.deepEqual(parseNativeSyncConfig(JSON.stringify({ version: 2, serverUrl: 'x', token: 'y' })), {
    serverUrl: '',
    token: ''
  });
});

test('comandos enviam o payload camelCase esperado e o caminho do workspace', async () => {
  const calls: { command: string; args: Record<string, unknown> | undefined }[] = [];
  const invoke: TauriInvoke = async <T>(
    command: string,
    args?: Record<string, unknown>
  ): Promise<T> => {
    calls.push({ command, args });
    if (command === 'desktop_workspace_path') {
      return '/workspace/nebula' as T;
    }
    if (command === 'native_sync_test_connection') {
      return {
        ok: true,
        manifestVersion: 1,
        generatedAt: '2026-01-01T00:00:00.000Z',
        files: 2,
        tombstones: 1,
        latencyMs: 10
      } as T;
    }
    return {
      dryRun: command === 'native_sync_preview',
      uploaded: 0,
      downloaded: 0,
      deletedLocal: 0,
      deletedRemote: 0,
      skipped: 1,
      conflicts: [],
      errors: [],
      durationMs: 1
    } as T;
  };
  const commands = createNativeSyncCommands(invoke);
  const config = { serverUrl: ' http://servidor:3000 ', token: ' token-secreto ' };

  const workspace = await commands.workspacePath();
  await commands.testConnection(` ${workspace} `, config);
  await commands.preview(workspace, config);
  await commands.run(workspace, config);

  assert.equal(calls[0]?.command, 'desktop_workspace_path');
  assert.deepEqual(calls[1], {
    command: 'native_sync_test_connection',
    args: {
      request: {
        workspace: workspace,
        serverUrl: 'http://servidor:3000',
        token: 'token-secreto'
      }
    }
  });
  assert.equal(calls[2]?.command, 'native_sync_preview');
  assert.equal(calls[3]?.command, 'native_sync_run');
  for (const call of calls.slice(1)) {
    const request = call.args?.request as Record<string, unknown>;
    assert.equal(request.workspace, workspace);
    assert.equal(request.token, 'token-secreto');
  }
});

test('erros são sanitizados e classificados para orientar o utilizador', () => {
  const secret = 'token-que-nao-pode-vazar';
  const sanitized = sanitizeNativeSyncError(
    new Error(`Falha ao usar o ${secret} no servidor`),
    secret,
    'fallback'
  );
  assert.equal(sanitized.includes(secret), false);
  assert.equal(sanitized.includes('••••'), true);
  assert.equal(
    sanitizeNativeSyncError('   ', secret, 'fallback'),
    'fallback'
  );

  assert.equal(
    classifyNativeSyncError('Token de sync ausente ou inválido.'),
    'unauthorized'
  );
  assert.equal(
    classifyNativeSyncError('O sync nativo está desabilitado ou indisponível no servidor.'),
    'unavailable'
  );
  assert.equal(
    classifyNativeSyncError('Já existe uma sincronização em andamento para este workspace.'),
    'locked'
  );
  assert.equal(
    classifyNativeSyncError('O estado de sync local está corrompido.'),
    'state'
  );
  assert.equal(
    classifyNativeSyncError('Não foi possível comunicar com o servidor de sync.'),
    'network'
  );
  assert.equal(classifyNativeSyncError('Erro desconhecido.'), 'unknown');
});
