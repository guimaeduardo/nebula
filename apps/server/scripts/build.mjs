#!/usr/bin/env node
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const serverDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDirectory = path.join(serverDirectory, 'dist');

await rm(outputDirectory, { recursive: true, force: true });
await build({
  entryPoints: [path.join(serverDirectory, 'src/index.ts')],
  outfile: path.join(outputDirectory, 'server.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'info'
});
