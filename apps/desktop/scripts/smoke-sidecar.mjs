#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { buildSidecar, repositoryRoot } from './build-sidecar.mjs';

const READY_PREFIX = '@nebula-sidecar-ready ';

const binary = await buildSidecar({ ifNeeded: true });
const temporaryRoot = await mkdtemp(path.join(tmpdir(), 'nebula-sidecar-smoke-'));
const workspace = path.join(temporaryRoot, 'workspace');
const accessToken = 'smoke-token-nao-usar-em-producao-1234567890';
const allowedOrigin = 'tauri://localhost';
let child = null;
let stderr = '';

try {
  child = spawn(binary, [], {
    cwd: repositoryRoot,
    env: {
      ...process.env,
      NEBULA_WORKSPACE: workspace,
      NEBULA_DESKTOP_TOKEN: accessToken,
      NEBULA_DESKTOP_ORIGINS: allowedOrigin,
      PORT: '0'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });

  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timeout aguardando o sidecar.')), 15000);
    const lines = readline.createInterface({ input: child.stdout });
    lines.on('line', (line) => {
      if (!line.startsWith(READY_PREFIX)) {
        return;
      }
      clearTimeout(timer);
      try {
        const payload = JSON.parse(line.slice(READY_PREFIX.length));
        resolve(payload.port);
      } catch (error) {
        reject(error);
      }
    });
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Sidecar encerrou antes de ficar pronto (código ${code}). ${stderr}`));
    });
  });

  const baseUrl = `http://127.0.0.1:${port}/api`;
  const unauthorized = await fetch(`${baseUrl}/health`);
  if (unauthorized.status !== 401) {
    throw new Error(`Esperava 401 sem token, recebeu ${unauthorized.status}.`);
  }

  const health = await fetch(`${baseUrl}/health`, {
    headers: { Authorization: `Bearer ${accessToken}`, Origin: allowedOrigin }
  });
  if (health.status !== 200 || health.headers.get('access-control-allow-origin') !== allowedOrigin) {
    throw new Error(`Health autenticado falhou (${health.status}).`);
  }

  const notePath = 'projetos/smoke/notas/sidecar.md';
  const content = '# Sidecar\n\ngravação atômica\n';
  const write = await fetch(`${baseUrl}/file?${new URLSearchParams({ path: notePath })}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Origin: allowedOrigin,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ content })
  });
  if (write.status !== 204) {
    throw new Error(`Escrita autenticada falhou (${write.status}).`);
  }

  const read = await fetch(`${baseUrl}/file?${new URLSearchParams({ path: notePath })}`, {
    headers: { Authorization: `Bearer ${accessToken}`, Origin: allowedOrigin }
  });
  const body = await read.json();
  if (body.content !== content) {
    throw new Error('Conteúdo lido pela API não corresponde ao gravado.');
  }

  const onDisk = await readFile(path.join(workspace, notePath), 'utf8');
  if (onDisk !== content) {
    throw new Error('Arquivo no disco não corresponde ao conteúdo gravado.');
  }

  console.log('[desktop] Smoke do sidecar OK: autenticação, escrita atômica e persistência em disco.');
} finally {
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        resolve();
      }, 3000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  await rm(temporaryRoot, { recursive: true, force: true });
}
