#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { buildSidecar, repositoryRoot } from './build-sidecar.mjs';

await buildSidecar({ ifNeeded: true });

const pnpmCommand = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

const child = spawn(pnpmCommand, ['--filter', '@nebula/ui', 'dev'], {
  cwd: repositoryRoot,
  env: process.env,
  stdio: 'inherit'
});

let forwardingSignal = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    forwardingSignal = true;
    if (!child.killed) {
      child.kill(signal);
    }
  });
}

child.on('error', (error) => {
  console.error(`[desktop] Falha ao iniciar a UI: ${error.message}`);
  process.exitCode = 1;
});

child.on('exit', (code, signal) => {
  if (signal && !forwardingSignal) {
    process.exitCode = 1;
  } else {
    process.exitCode = code ?? 0;
  }
});
