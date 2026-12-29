import { constants, realpathSync, type Stats } from 'node:fs';
import {
  lstat,
  mkdir,
  open,
  realpath,
  type FileHandle
} from 'node:fs/promises';
import path from 'node:path';
import { NativeSyncError, internalError, invalidPath } from './errors';

function isErrno(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

function isInsideRoot(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

export interface LocatedFile {
  absolutePath: string;
  info: Stats;
}

export interface OpenedFile {
  handle: FileHandle;
  info: Stats;
}

/**
 * Operações de filesystem restritas à raiz canônica do workspace.
 * Nenhum segmento existente pode ser um symlink, inclusive os metadados internos.
 */
export class WorkspaceFs {
  private constructor(readonly root: string) {}

  static fromRoot(rootDirectory: string): WorkspaceFs {
    try {
      return new WorkspaceFs(realpathSync(rootDirectory));
    } catch (error) {
      throw internalError('Não foi possível resolver a raiz do workspace.', error);
    }
  }

  async ensureDirectory(relativeDirectory: string): Promise<string> {
    const segments = relativeDirectory === '' ? [] : relativeDirectory.split('/');
    let current = this.root;

    for (const segment of segments) {
      if (segment === '' || segment === '.' || segment === '..') {
        throw invalidPath();
      }
      const next = path.join(current, segment);
      let info: Stats;
      try {
        info = await lstat(next);
      } catch (error) {
        if (!isErrno(error, 'ENOENT')) {
          throw internalError('Não foi possível acessar um diretório do workspace.', error);
        }
        try {
          await mkdir(next, { mode: 0o755 });
        } catch (mkdirError) {
          if (!isErrno(mkdirError, 'EEXIST')) {
            throw internalError('Não foi possível criar um diretório do workspace.', mkdirError);
          }
        }
        try {
          info = await lstat(next);
        } catch (statError) {
          throw internalError('Não foi possível verificar o diretório criado.', statError);
        }
      }

      if (info.isSymbolicLink() || !info.isDirectory()) {
        throw invalidPath('Um diretório do caminho não é um diretório comum.');
      }
      current = next;
    }

    try {
      const canonical = await realpath(current);
      if (canonical !== this.root && !isInsideRoot(this.root, canonical)) {
        throw invalidPath('O diretório resolveu para fora do workspace.');
      }
      return canonical;
    } catch (error) {
      if (error instanceof NativeSyncError) {
        throw error;
      }
      throw internalError('Não foi possível validar o diretório do workspace.', error);
    }
  }

  async ensureParent(relativePath: string): Promise<string> {
    const separator = relativePath.lastIndexOf('/');
    return this.ensureDirectory(separator === -1 ? '' : relativePath.slice(0, separator));
  }

  async ensureStagingDirectory(): Promise<string> {
    return this.ensureDirectory('.nebula/sync-tmp');
  }

  /** Retorna o arquivo somente se todos os componentes forem diretórios/arquivo comuns. */
  async locateFile(relativePath: string): Promise<LocatedFile | null> {
    const segments = relativePath.split('/');
    let current = this.root;
    let fileInfo: Stats | null = null;

    for (const [index, segment] of segments.entries()) {
      current = path.join(current, segment);
      let info: Stats;
      try {
        info = await lstat(current);
      } catch (error) {
        if (isErrno(error, 'ENOENT')) {
          return null;
        }
        throw internalError('Não foi possível acessar o arquivo no workspace.', error);
      }

      if (info.isSymbolicLink()) {
        throw invalidPath('Links simbólicos não são permitidos no sync.');
      }
      if (index < segments.length - 1) {
        if (!info.isDirectory()) {
          throw invalidPath('Um diretório do caminho não é um diretório comum.');
        }
      } else {
        if (!info.isFile()) {
          throw invalidPath('O caminho não aponta para um arquivo comum.');
        }
        fileInfo = info;
      }
    }

    if (fileInfo === null) {
      throw invalidPath('O caminho não aponta para um arquivo comum.');
    }

    try {
      const canonical = await realpath(current);
      if (!isInsideRoot(this.root, canonical)) {
        throw invalidPath('O arquivo resolveu para fora do workspace.');
      }
      return { absolutePath: current, info: fileInfo };
    } catch (error) {
      if (error instanceof NativeSyncError) {
        throw error;
      }
      throw internalError('Não foi possível validar o arquivo no workspace.', error);
    }
  }

  async openForRead(relativePath: string): Promise<OpenedFile | null> {
    const located = await this.locateFile(relativePath);
    if (located === null) {
      return null;
    }

    let handle: FileHandle;
    try {
      handle = await open(located.absolutePath, constants.O_RDONLY | constants.O_NOFOLLOW);
    } catch (error) {
      if (isErrno(error, 'ENOENT')) {
        return null;
      }
      if (isErrno(error, 'ELOOP')) {
        throw invalidPath('Links simbólicos não são permitidos no sync.');
      }
      throw internalError('Não foi possível abrir o arquivo no workspace.', error);
    }

    try {
      const info = await handle.stat();
      if (!info.isFile()) {
        throw invalidPath('O caminho não aponta para um arquivo comum.');
      }
      return { handle, info };
    } catch (error) {
      await handle.close().catch(() => undefined);
      throw error;
    }
  }
}
