#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { pnpmInvocation } from '../../../scripts/pnpm.mjs';
import { buildSidecar, repositoryRoot } from './build-sidecar.mjs';

const uiBuildInvocation = pnpmInvocation(['build']);

console.log('[desktop] Gerando a SPA existente (packages/ui/build)…');
const uiBuild = spawnSync(uiBuildInvocation.command, uiBuildInvocation.args, {
  cwd: repositoryRoot,
  env: process.env,
  stdio: 'inherit'
});

if (uiBuild.error) {
  throw uiBuild.error;
}
if (uiBuild.status !== 0) {
  throw new Error(`pnpm build terminou com código ${uiBuild.status ?? 'desconhecido'}.`);
}

await buildSidecar({ ifNeeded: true });
