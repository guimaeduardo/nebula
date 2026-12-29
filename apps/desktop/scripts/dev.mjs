#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { pnpmInvocation } from '../../../scripts/pnpm.mjs';
import { buildSidecar, repositoryRoot } from './build-sidecar.mjs';

await buildSidecar({ ifNeeded: true });

const uiDevInvocation = pnpmInvocation(['--filter', '@nebula/ui', 'dev']);

const child = spawn(uiDevInvocation.command, uiDevInvocation.args, {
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
