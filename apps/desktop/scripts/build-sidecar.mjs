#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
export const repositoryRoot = path.resolve(scriptDirectory, '../../..');
const desktopDirectory = path.resolve(scriptDirectory, '..');
const serverEntry = path.join(repositoryRoot, 'apps/server/src/index.ts');
const binariesDirectory = path.join(desktopDirectory, 'src-tauri/binaries');
const nodeCacheDirectory = path.join(desktopDirectory, '.cache', 'node');
const SEA_FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';

function hostTriple() {
  if (process.platform === 'linux') {
    if (process.arch === 'x64') {
      return 'x86_64-unknown-linux-gnu';
    }
    if (process.arch === 'arm64') {
      return 'aarch64-unknown-linux-gnu';
    }
    throw new Error(`Arquitetura Linux não suportada para o sidecar: ${process.arch}.`);
  }
  if (process.platform === 'win32') {
    if (process.arch === 'x64') {
      return 'x86_64-pc-windows-msvc';
    }
    if (process.arch === 'arm64') {
      return 'aarch64-pc-windows-msvc';
    }
    throw new Error(`Arquitetura Windows não suportada para o sidecar: ${process.arch}.`);
  }
  throw new Error(`O sidecar desktop só é suportado em Linux e Windows (plataforma atual: ${process.platform}).`);
}

function resolveTargetTriple() {
  const host = hostTriple();
  const requested =
    process.env.TAURI_ENV_TARGET_TRIPLE?.trim() || process.env.NEBULA_DESKTOP_TARGET_TRIPLE?.trim();
  if (requested && requested !== host) {
    throw new Error(
      `Compilação cruzada do sidecar não é suportada: host ${host}, alvo solicitado ${requested}. ` +
        'Gere os pacotes na arquitetura de destino.'
    );
  }
  return host;
}

async function collectFiles(directory, result = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await collectFiles(fullPath, result);
    } else if (entry.isFile()) {
      result.push(fullPath);
    }
  }
  return result;
}

async function newestMtime(files) {
  let newest = 0;
  for (const file of files) {
    const info = await stat(file);
    if (info.mtimeMs > newest) {
      newest = info.mtimeMs;
    }
  }
  return newest;
}

async function buildFingerprint(triple) {
  const files = [
    ...(await collectFiles(path.join(repositoryRoot, 'apps/server/src'))),
    ...(await collectFiles(path.join(repositoryRoot, 'packages/shared/src'))),
    path.join(repositoryRoot, 'pnpm-lock.yaml'),
    fileURLToPath(import.meta.url)
  ];
  return {
    node: process.version,
    triple,
    nodeRuntime: process.env.NEBULA_DESKTOP_NODE_BINARY?.trim() ?? 'official',
    sourcesMtime: await newestMtime(files)
  };
}

async function isUpToDate(binaryPath, stampPath, fingerprint) {
  try {
    const [binaryInfo, stampText] = await Promise.all([
      stat(binaryPath),
      readFile(stampPath, 'utf8')
    ]);
    const stamp = JSON.parse(stampText);
    return (
      binaryInfo.isFile() &&
      stamp.node === fingerprint.node &&
      stamp.triple === fingerprint.triple &&
      stamp.nodeRuntime === fingerprint.nodeRuntime &&
      stamp.sourcesMtime === fingerprint.sourcesMtime &&
      binaryInfo.mtimeMs >= fingerprint.sourcesMtime
    );
  } catch {
    return false;
  }
}

function run(command, args) {
  try {
    return execFileSync(command, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 16 * 1024 * 1024
    });
  } catch (error) {
    const stderr = typeof error?.stderr === 'string' ? error.stderr.trim() : '';
    const stdout = typeof error?.stdout === 'string' ? error.stdout.trim() : '';
    const detail = [stderr, stdout].filter(Boolean).join('\n');
    throw new Error(
      `Falha ao executar ${path.basename(command)} ${args.join(' ')}${detail ? `:\n${detail}` : ''}`,
      { cause: error }
    );
  }
}

function normalizeCommandOutput(value) {
  if (typeof value === 'string') {
    return value.trim();
  }
  if (Buffer.isBuffer(value)) {
    return value.toString('utf8').trim();
  }
  return '';
}

function describeProbeFailure(probe) {
  const parts = [];
  if (probe.error) {
    parts.push(`erro: ${probe.error}`);
  }
  if (probe.code !== undefined) {
    parts.push(`code: ${String(probe.code)}`);
  }
  if (probe.status !== undefined && probe.status !== null) {
    parts.push(`exit: ${String(probe.status)}`);
  }
  if (probe.signal) {
    parts.push(`signal: ${String(probe.signal)}`);
  }
  if (probe.stdout) {
    parts.push(`stdout: ${JSON.stringify(probe.stdout)}`);
  }
  if (probe.stderr) {
    parts.push(`stderr: ${JSON.stringify(probe.stderr)}`);
  }
  return parts.join(', ') || 'sem detalhes';
}

function probeNodeRuntime(candidate) {
  try {
    const stdout = execFileSync(candidate, ['--version'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 30_000,
      windowsHide: true
    }).trim();
    return { ok: true, version: stdout };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      code: error?.code,
      status: error?.status,
      signal: error?.signal,
      stdout: normalizeCommandOutput(error?.stdout),
      stderr: normalizeCommandOutput(error?.stderr)
    };
  }
}

function assertMatchingNodeVersion(candidate, probe) {
  if (!probe.ok) {
    throw new Error(
      `Não foi possível executar o Node em "${candidate}": ${describeProbeFailure(probe)}`
    );
  }
  if (probe.version !== process.version) {
    throw new Error(
      `O Node usado no sidecar deve ser exatamente ${process.version}; "${candidate}" é ${probe.version}.`
    );
  }
  return true;
}

async function verifyNodeRuntime(candidate) {
  const attempts = process.platform === 'win32' ? 3 : 1;
  let probe = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    probe = probeNodeRuntime(candidate);
    const transientFailure =
      !probe.ok &&
      ['UNKNOWN', 'EACCES', 'EPERM', 'EBUSY', 'ETIMEDOUT'].includes(String(probe.code));
    if (probe.ok || !transientFailure || attempt === attempts) {
      return assertMatchingNodeVersion(candidate, probe);
    }
    console.warn(
      `[desktop] Falha transitória ao executar ${path.basename(candidate)} ` +
        `(${describeProbeFailure(probe)}); tentando novamente (${attempt + 1}/${attempts})…`
    );
    await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
  }
  return assertMatchingNodeVersion(candidate, probe);
}

async function listDirectory(directory) {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    const listing = entries
      .slice(0, 30)
      .map((entry) => `${entry.name}${entry.isDirectory() ? '/' : ''}`)
      .join(', ');
    return listing || '(vazio)';
  } catch (error) {
    return `(não foi possível listar: ${error instanceof Error ? error.message : String(error)})`;
  }
}

async function assertNodeBinaryExtracted(candidate, cacheDirectory, distribution) {
  try {
    const info = await stat(candidate);
    if (!info.isFile() || info.size === 0) {
      throw new Error(
        `o caminho não é um arquivo regular não vazio (${info.isFile() ? `${info.size} bytes` : 'não é arquivo'})`
      );
    }
  } catch (error) {
    const distributionDirectory = path.join(cacheDirectory, distribution);
    const rootListing = await listDirectory(cacheDirectory);
    const distributionListing = await listDirectory(distributionDirectory);
    throw new Error(
      `O runtime Node não foi encontrado após a extração em "${candidate}" ` +
        `(${error instanceof Error ? error.message : String(error)}). ` +
        `Conteúdo de "${cacheDirectory}": [${rootListing}]. ` +
        `Conteúdo de "${distributionDirectory}": [${distributionListing}].`,
      { cause: error }
    );
  }
}

async function extractNodeRuntimeArchive({
  isWindows,
  archivePath,
  cacheDirectory,
  distribution,
  nodeBinary
}) {
  if (!isWindows) {
    run('tar', ['-xJf', archivePath, '-C', cacheDirectory, `${distribution}/bin/node`]);
    return;
  }

  let tarFailure = null;
  try {
    run('tar.exe', ['-xf', archivePath, '-C', cacheDirectory, `${distribution}/node.exe`]);
    const info = await stat(nodeBinary);
    if (info.isFile() && info.size > 0) {
      return;
    }
    tarFailure = new Error('tar.exe terminou sem extrair node.exe');
  } catch (error) {
    tarFailure = error;
  }

  console.warn(
    `[desktop] tar.exe não extraiu o Node no Windows ` +
      `(${tarFailure instanceof Error ? tarFailure.message : String(tarFailure)}); usando Expand-Archive…`
  );

  const escapedArchive = archivePath.replace(/'/g, "''");
  const escapedDestination = cacheDirectory.replace(/'/g, "''");
  try {
    run('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Expand-Archive -LiteralPath '${escapedArchive}' -DestinationPath '${escapedDestination}' -Force`
    ]);
  } catch (error) {
    const tarDetail = tarFailure instanceof Error ? tarFailure.message : String(tarFailure);
    const expandDetail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Falha ao extrair ${path.basename(archivePath)} no Windows. ` +
        `tar.exe: ${tarDetail} | Expand-Archive: ${expandDetail}`,
      { cause: error }
    );
  }
}

async function findSigntool() {
  try {
    const output = execFileSync('where.exe', ['signtool'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const found = output
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((line) => line.replace(/\0/g, '').trim())
      .find(Boolean);
    if (found) {
      return found;
    }
  } catch {
    // Continua para a busca nos Windows Kits.
  }

  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const kitsBin = path.join(programFilesX86, 'Windows Kits', '10', 'bin');
  try {
    const entries = await readdir(kitsBin, { withFileTypes: true });
    const versions = entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
      .reverse();
    for (const version of versions) {
      for (const architecture of ['x64', 'arm64', 'x86']) {
        const candidate = path.join(kitsBin, version, architecture, 'signtool.exe');
        try {
          await stat(candidate);
          return candidate;
        } catch {
          // Tenta a próxima arquitetura/versão.
        }
      }
    }
  } catch {
    // Windows Kits ausente ou inacessível.
  }

  return null;
}

async function removeAuthenticodeSignature(binaryPath) {
  const signtool = await findSigntool();
  if (!signtool) {
    throw new Error(
      'signtool.exe não foi encontrado para remover a assinatura Authenticode do Node oficial antes do postject. ' +
        'Instale o Windows SDK (Signing Tools) e verifique se signtool está no PATH.'
    );
  }
  try {
    run(signtool, ['remove', '/s', binaryPath]);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Não foi possível remover a assinatura Authenticode do Node com signtool: ${detail}`,
      { cause: error }
    );
  }
}

/**
 * O Node SEA precisa de uma distribuição oficial do Node: algumas builds de
 * distro são remontadas de forma incompatível com a injeção ELF do postject.
 * A distribuição oficial é baixada uma vez, verificada por SHA-256 e cacheada.
 */
async function resolveSealedNodeRuntime() {
  const configured = process.env.NEBULA_DESKTOP_NODE_BINARY?.trim();
  if (configured) {
    const candidate = path.resolve(configured);
    try {
      await verifyNodeRuntime(candidate);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`NEBULA_DESKTOP_NODE_BINARY inválido: ${detail}`, { cause: error });
    }
    return candidate;
  }

  if (process.arch !== 'x64' && process.arch !== 'arm64') {
    throw new Error(`Arquitetura sem Node oficial para SEA: ${process.arch}.`);
  }

  const version = process.version;
  const architecture = process.arch === 'x64' ? 'x64' : 'arm64';
  const isWindows = process.platform === 'win32';
  const distribution = isWindows
    ? `node-${version}-win-${architecture}`
    : `node-${version}-linux-${architecture}`;
  const cacheDirectory = path.join(nodeCacheDirectory, version, architecture);
  const nodeBinary = isWindows
    ? path.join(cacheDirectory, distribution, 'node.exe')
    : path.join(cacheDirectory, distribution, 'bin', 'node');

  try {
    const cachedInfo = await stat(nodeBinary);
    if (cachedInfo.isFile()) {
      try {
        await verifyNodeRuntime(nodeBinary);
        return nodeBinary;
      } catch (error) {
        console.warn(
          `[desktop] Runtime Node em cache inválido; será baixado novamente: ` +
            `${error instanceof Error ? error.message : String(error)}`
        );
      }
    }
  } catch {
    // Cache ausente ou incompleto: baixa novamente.
  }

  const baseUrl = `https://nodejs.org/dist/${version}`;
  const archiveName = isWindows ? `${distribution}.zip` : `${distribution}.tar.xz`;
  console.log(`[desktop] Baixando Node oficial ${version} (${architecture}) para o SEA…`);

  const sumsResponse = await fetch(`${baseUrl}/SHASUMS256.txt`);
  if (!sumsResponse.ok) {
    throw new Error(`Não foi possível obter SHASUMS256.txt do Node ${version}: HTTP ${sumsResponse.status}.`);
  }
  const sums = await sumsResponse.text();
  const checksumLine = sums
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .find((parts) => parts.length === 2 && parts[1] === archiveName);
  if (!checksumLine || !/^[a-f0-9]{64}$/i.test(checksumLine[0])) {
    throw new Error(`Checksum oficial não encontrado para ${archiveName}.`);
  }

  const archiveResponse = await fetch(`${baseUrl}/${archiveName}`);
  if (!archiveResponse.ok) {
    throw new Error(`Não foi possível baixar ${archiveName}: HTTP ${archiveResponse.status}.`);
  }
  const archiveBytes = Buffer.from(await archiveResponse.arrayBuffer());
  const actualChecksum = createHash('sha256').update(archiveBytes).digest('hex');
  if (actualChecksum !== checksumLine[0].toLowerCase()) {
    throw new Error(`Checksum inválido para ${archiveName}; o download foi descartado.`);
  }

  await rm(cacheDirectory, { recursive: true, force: true });
  await mkdir(cacheDirectory, { recursive: true });
  const archivePath = path.join(cacheDirectory, archiveName);
  let runtimeReady = false;
  try {
    await writeFile(archivePath, archiveBytes);
    console.log(`[desktop] Extraindo Node oficial ${archiveName}…`);
    await extractNodeRuntimeArchive({
      isWindows,
      archivePath,
      cacheDirectory,
      distribution,
      nodeBinary
    });
    await assertNodeBinaryExtracted(nodeBinary, cacheDirectory, distribution);
    try {
      await verifyNodeRuntime(nodeBinary);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(
        `O Node oficial baixado não pôde ser executado em "${nodeBinary}": ${detail}`,
        { cause: error }
      );
    }
    runtimeReady = true;
  } finally {
    await rm(archivePath, { force: true });
    if (!runtimeReady) {
      await rm(cacheDirectory, { recursive: true, force: true });
    }
  }

  return nodeBinary;
}

export async function buildSidecar({ ifNeeded = false } = {}) {
  const triple = resolveTargetTriple();
  const binaryName = `nebula-server-${triple}${process.platform === 'win32' ? '.exe' : ''}`;
  const binaryPath = path.join(binariesDirectory, binaryName);
  const stampPath = `${binaryPath}.build.json`;
  const fingerprint = await buildFingerprint(triple);

  if (ifNeeded && (await isUpToDate(binaryPath, stampPath, fingerprint))) {
    console.log(`[desktop] Sidecar atualizado: ${path.relative(repositoryRoot, binaryPath)}`);
    return binaryPath;
  }

  const nodeRuntime = await resolveSealedNodeRuntime();
  console.log(`[desktop] Gerando sidecar Node SEA (${triple})…`);
  await mkdir(binariesDirectory, { recursive: true });
  const workDirectory = await mkdtemp(path.join(tmpdir(), 'nebula-sidecar-'));
  const stagingPath = path.join(binariesDirectory, `.${binaryName}.${process.pid}.tmp`);

  try {
    const bundlePath = path.join(workDirectory, 'server.cjs');
    await build({
      entryPoints: [serverEntry],
      outfile: bundlePath,
      bundle: true,
      platform: 'node',
      target: 'node22',
      format: 'cjs',
      sourcemap: false,
      legalComments: 'none',
      logLevel: 'warning',
      define: {
        'import.meta.url': JSON.stringify(pathToFileURL(serverEntry).href)
      }
    });

    const blobPath = path.join(workDirectory, 'server.blob');
    const seaConfigPath = path.join(workDirectory, 'sea-config.json');
    await writeFile(
      seaConfigPath,
      JSON.stringify({
        main: bundlePath,
        output: blobPath,
        disableExperimentalSEAWarning: true,
        useSnapshot: false,
        useCodeCache: false
      })
    );
    run(nodeRuntime, ['--experimental-sea-config', seaConfigPath]);

    const require = createRequire(import.meta.url);
    const postjectPackagePath = require.resolve('postject/package.json');
    const postjectPackage = JSON.parse(await readFile(postjectPackagePath, 'utf8'));
    const postjectCli = path.resolve(path.dirname(postjectPackagePath), postjectPackage.bin.postject);

    const injectedBinaryPath = path.join(workDirectory, binaryName);
    await copyFile(nodeRuntime, injectedBinaryPath);
    if (process.platform === 'win32') {
      await removeAuthenticodeSignature(injectedBinaryPath);
    }
    run(process.execPath, [
      postjectCli,
      injectedBinaryPath,
      'NODE_SEA_BLOB',
      blobPath,
      '--sentinel-fuse',
      SEA_FUSE
    ]);

    await copyFile(injectedBinaryPath, stagingPath);
    if (process.platform !== 'win32') {
      await chmod(stagingPath, 0o755);
    }
    if (process.platform === 'win32') {
      await rm(binaryPath, { force: true });
    }
    await rename(stagingPath, binaryPath);
    await writeFile(stampPath, `${JSON.stringify(fingerprint, null, 2)}\n`);
    console.log(`[desktop] Sidecar pronto: ${path.relative(repositoryRoot, binaryPath)}`);
    return binaryPath;
  } finally {
    await rm(stagingPath, { force: true });
    await rm(workDirectory, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ifNeeded = process.argv.includes('--if-needed');
  buildSidecar({ ifNeeded }).catch((error) => {
    console.error(`[desktop] ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  });
}
