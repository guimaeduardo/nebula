#!/usr/bin/env node
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pnpmInvocation } from './pnpm.mjs';

const rootDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const color = (code, text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);

const services = [
  { label: 'server', colorCode: '36', args: ['--filter', '@nebula/server', 'dev'] },
  { label: 'ui', colorCode: '35', args: ['--filter', '@nebula/ui', 'dev'] }
];

const labelWidth = Math.max(...services.map((service) => service.label.length)) + 1;
const serverPort = process.env.PORT || '8787';

function labelFor(service) {
  return `[${service.label}]`.padEnd(labelWidth, ' ');
}

function prefixFor(service) {
  return color(service.colorCode, labelFor(service));
}

function pipeWithPrefix(stream, service, target) {
  let buffer = '';
  const prefix = prefixFor(service);
  stream.setEncoding('utf8');

  const writeLine = (line) => {
    if (line.length === 0) {
      target.write('\n');
    } else {
      target.write(`${prefix} ${line}\n`);
    }
  };

  stream.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      writeLine(line);
    }
  });

  stream.on('end', () => {
    if (buffer.length > 0) {
      writeLine(buffer);
      buffer = '';
    }
  });
}

console.log(`${color('1', 'Nebula')} · ambiente de desenvolvimento`);
console.log(`  API local  ${color('36', `http://127.0.0.1:${serverPort}`)}`);
console.log(`  Interface  ${color('35', 'http://localhost:5173')}`);
console.log('');

const children = [];
let stopping = false;
let finalExitCode = 0;
let forceKillTimer = null;

function signalChild(record, signal) {
  if (record.exited || record.child.pid === undefined) {
    return;
  }

  try {
    if (process.platform === 'win32') {
      record.child.kill(signal);
    } else {
      // Cada serviço roda em seu próprio grupo de processos para que o
      // encerramento alcance também vite/tsx e os processos que eles criam.
      process.kill(-record.child.pid, signal);
    }
  } catch (error) {
    if (error && error.code === 'ESRCH') {
      return;
    }
    try {
      record.child.kill(signal);
    } catch {
      // Processo já encerrado.
    }
  }
}

function maybeFinish() {
  if (!stopping) {
    return;
  }

  if (children.every((record) => record.exited)) {
    if (forceKillTimer) {
      clearTimeout(forceKillTimer);
    }
    process.exit(finalExitCode);
  }
}

function shutdown(exitCode) {
  if (stopping) {
    return;
  }

  stopping = true;
  finalExitCode = exitCode;
  process.stdout.write('\n');
  console.log(color('2', 'Encerrando servidor e interface…'));

  for (const record of children) {
    signalChild(record, 'SIGTERM');
  }

  forceKillTimer = setTimeout(() => {
    for (const record of children) {
      signalChild(record, 'SIGKILL');
    }
  }, 4000);
  forceKillTimer.unref();
  maybeFinish();
}

function spawnService(service) {
  const env = { ...process.env, FORCE_COLOR: useColor ? '1' : '0' };
  const invocation = pnpmInvocation(service.args);
  const child = spawn(invocation.command, invocation.args, {
    cwd: rootDirectory,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32'
  });

  const record = { ...service, child, exited: false };
  children.push(record);

  pipeWithPrefix(child.stdout, service, process.stdout);
  pipeWithPrefix(child.stderr, service, process.stderr);

  child.on('error', (error) => {
    record.exited = true;
    console.error(`${prefixFor(service)} falha ao iniciar: ${error.message}`);
    shutdown(1);
    maybeFinish();
  });

  child.on('exit', (code, signal) => {
    record.exited = true;

    if (!stopping) {
      const reason = signal ? `sinal ${signal}` : `código ${code ?? 'desconhecido'}`;
      console.error(`\n${prefixFor(service)} encerrou inesperadamente (${reason}).`);
      shutdown(code && code !== 0 ? code : 1);
    }

    maybeFinish();
  });
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

for (const service of services) {
  spawnService(service);
}
