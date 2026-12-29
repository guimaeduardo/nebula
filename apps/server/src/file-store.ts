import { randomBytes } from 'node:crypto';
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  unlink,
  writeFile
} from 'node:fs/promises';
import path from 'node:path';
import {
  MAX_ATTACHMENT_BYTES,
  PROJECTS_DIRECTORY,
  PROJECT_MANIFEST_FILE,
  SERVER_METADATA_DIRECTORY,
  isSupportedAttachmentExtension,
  isSupportedExtension,
  isValidFileName,
  isValidSlug,
  parseProjectManifest,
  projectRootPath,
  type StorageEntry
} from '@nebula/shared';
import { WorkspaceError, isErrnoException, mapFsError } from './errors';
import {
  assertSupportedFile,
  normalizeAttachmentPath,
  normalizeRelativePath
} from './paths';

export interface BackupTextFile {
  /** Caminho relativo ao workspace, com barras "/". */
  path: string;
  content: string;
}

const BACKUP_SKIPPED_DIRECTORIES = new Set(['node_modules']);

function joinRelative(directory: string, name: string): string {
  return directory === '' ? name : `${directory}/${name}`;
}

function compareEntries(a: StorageEntry, b: StorageEntry): number {
  if (a.kind !== b.kind) {
    return a.kind === 'directory' ? -1 : 1;
  }
  return a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' });
}

/**
 * Acesso confinado à raiz do workspace.
 * Toda operação valida o caminho relativo, rejeita links simbólicos e
 * garante que o destino final permaneça dentro da raiz.
 */
export class FileStore {
  private deleteQueue: Promise<void> = Promise.resolve();

  private constructor(private readonly root: string) {}

  static async create(rootDirectory: string): Promise<FileStore> {
    const absoluteRoot = path.resolve(rootDirectory);
    try {
      await mkdir(absoluteRoot, { recursive: true });
      return new FileStore(await realpath(absoluteRoot));
    } catch (error) {
      throw new WorkspaceError(
        'internal',
        `Não foi possível preparar o workspace em "${absoluteRoot}".`,
        { cause: error }
      );
    }
  }

  get workspaceRoot(): string {
    return this.root;
  }

  async list(directory = ''): Promise<StorageEntry[]> {
    const relativeDirectory = normalizeRelativePath(directory, { allowRoot: true });
    const absoluteDirectory = await this.resolveWithoutSymlinks(relativeDirectory);

    try {
      const dirents = await readdir(absoluteDirectory, { withFileTypes: true });
      const entries = await Promise.all(
        dirents.map(async (dirent): Promise<StorageEntry | null> => {
          if (dirent.name === SERVER_METADATA_DIRECTORY) {
            return null;
          }
          const childRelative = joinRelative(relativeDirectory, dirent.name);
          const absoluteChild = path.join(absoluteDirectory, dirent.name);

          let info;
          try {
            info = await lstat(absoluteChild);
          } catch (error) {
            if (isErrnoException(error) && error.code === 'ENOENT') {
              return null;
            }
            throw mapFsError(error, childRelative);
          }

          if (info.isSymbolicLink()) {
            return null;
          }

          if (info.isDirectory()) {
            return {
              path: childRelative,
              name: dirent.name,
              kind: 'directory',
              size: null,
              modifiedAt: info.mtime.toISOString()
            };
          }

          if (
            info.isFile() &&
            (isSupportedExtension(dirent.name) || isSupportedAttachmentExtension(dirent.name))
          ) {
            return {
              path: childRelative,
              name: dirent.name,
              kind: 'file',
              size: info.size,
              modifiedAt: info.mtime.toISOString()
            };
          }

          return null;
        })
      );

      return entries
        .filter((entry): entry is StorageEntry => entry !== null)
        .sort(compareEntries);
    } catch (error) {
      throw mapFsError(error, relativeDirectory);
    }
  }

  /**
   * Lê todos os `.md`/`.json` do workspace que fazem parte de um backup.
   * Ignora `.nebula`, arquivos/pastas ocultos, temporários e links simbólicos.
   */
  async readBackupFiles(): Promise<BackupTextFile[]> {
    const files: BackupTextFile[] = [];
    await this.walkBackupFiles('', files);
    return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  }

  private async walkBackupFiles(
    relativeDirectory: string,
    result: BackupTextFile[]
  ): Promise<void> {
    const absoluteDirectory =
      relativeDirectory === ''
        ? this.root
        : await this.resolveWithoutSymlinks(relativeDirectory);

    let entries;
    try {
      entries = await readdir(absoluteDirectory, { withFileTypes: true });
    } catch (error) {
      if (isErrnoException(error) && error.code === 'ENOENT') {
        return;
      }
      throw mapFsError(error, relativeDirectory);
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.') || BACKUP_SKIPPED_DIRECTORIES.has(entry.name)) {
        continue;
      }
      const relativePath = joinRelative(relativeDirectory, entry.name);
      const absolutePath = path.join(absoluteDirectory, entry.name);

      let info;
      try {
        info = await lstat(absolutePath);
      } catch (error) {
        if (isErrnoException(error) && error.code === 'ENOENT') {
          continue;
        }
        throw mapFsError(error, relativePath);
      }
      if (info.isSymbolicLink()) {
        continue;
      }
      if (info.isDirectory()) {
        await this.walkBackupFiles(relativePath, result);
        continue;
      }
      if (!info.isFile() || !isSupportedExtension(entry.name)) {
        continue;
      }
      if (normalizeRelativePath(relativePath) !== relativePath) {
        continue;
      }

      try {
        result.push({ path: relativePath, content: await readFile(absolutePath, 'utf8') });
      } catch (error) {
        if (isErrnoException(error) && error.code === 'ENOENT') {
          continue;
        }
        throw mapFsError(error, relativePath);
      }
    }
  }

  async readText(relativePath: string): Promise<string> {
    const normalized = normalizeRelativePath(relativePath);
    assertSupportedFile(normalized);
    const absolutePath = await this.resolveWithoutSymlinks(normalized);

    try {
      const info = await lstat(absolutePath);
      if (!info.isFile()) {
        throw new WorkspaceError(
          'invalid_path',
          `O caminho "${normalized}" não aponta para um arquivo.`
        );
      }
      return await readFile(absolutePath, 'utf8');
    } catch (error) {
      throw mapFsError(error, normalized);
    }
  }

  async writeText(relativePath: string, content: string): Promise<void> {
    const normalized = normalizeRelativePath(relativePath);
    assertSupportedFile(normalized);
    const absolutePath = await this.resolveWithoutSymlinks(normalized);
    const directory = path.dirname(absolutePath);

    let temporaryPath: string | null = null;

    try {
      await mkdir(directory, { recursive: true });
      await this.resolveWithoutSymlinks(normalized);

      const existing = await lstat(absolutePath).catch((error: unknown) => {
        if (isErrnoException(error) && error.code === 'ENOENT') {
          return null;
        }
        throw error;
      });

      if (existing !== null && !existing.isFile()) {
        throw new WorkspaceError(
          'invalid_path',
          `O caminho "${normalized}" já existe e não é um arquivo comum.`
        );
      }

      temporaryPath = path.join(
        directory,
        `.${path.basename(absolutePath)}.${randomBytes(6).toString('hex')}.tmp`
      );

      await writeFile(temporaryPath, content, { encoding: 'utf8', flag: 'wx' });
      await rename(temporaryPath, absolutePath);
      temporaryPath = null;
    } catch (error) {
      throw mapFsError(error, normalized);
    } finally {
      if (temporaryPath !== null) {
        await unlink(temporaryPath).catch(() => undefined);
      }
    }
  }

  async readAttachment(
    relativePath: string
  ): Promise<{ bytes: Uint8Array<ArrayBuffer>; contentType: string }> {
    const { normalized, contentType } = normalizeAttachmentPath(relativePath);
    const absolutePath = await this.resolveWithoutSymlinks(normalized);

    try {
      const info = await lstat(absolutePath);
      if (!info.isFile()) {
        throw new WorkspaceError(
          'invalid_path',
          `O caminho "${normalized}" não aponta para um arquivo.`
        );
      }
      const fileBytes = await readFile(absolutePath);
      const bytes = new Uint8Array(fileBytes.byteLength);
      bytes.set(fileBytes);
      return { bytes, contentType };
    } catch (error) {
      throw mapFsError(error, normalized);
    }
  }

  async writeAttachment(relativePath: string, bytes: Uint8Array): Promise<void> {
    const { normalized } = normalizeAttachmentPath(relativePath);
    if (bytes.byteLength === 0) {
      throw new WorkspaceError('invalid_request', 'O anexo enviado está vazio.');
    }
    if (bytes.byteLength > MAX_ATTACHMENT_BYTES) {
      throw new WorkspaceError(
        'invalid_request',
        'O anexo excede o limite de 10 MiB permitido por arquivo.'
      );
    }

    const absolutePath = await this.resolveWithoutSymlinks(normalized);
    const directory = path.dirname(absolutePath);
    let temporaryPath: string | null = null;

    try {
      await mkdir(directory, { recursive: true });
      await this.resolveWithoutSymlinks(normalized);

      const existing = await lstat(absolutePath).catch((error: unknown) => {
        if (isErrnoException(error) && error.code === 'ENOENT') {
          return null;
        }
        throw error;
      });
      if (existing !== null && !existing.isFile()) {
        throw new WorkspaceError(
          'invalid_path',
          `O caminho "${normalized}" já existe e não é um arquivo comum.`
        );
      }

      temporaryPath = path.join(
        directory,
        `.${path.basename(absolutePath)}.${randomBytes(6).toString('hex')}.tmp`
      );
      await writeFile(temporaryPath, bytes, { flag: 'wx' });
      await rename(temporaryPath, absolutePath);
      temporaryPath = null;
    } catch (error) {
      throw mapFsError(error, normalized);
    } finally {
      if (temporaryPath !== null) {
        await unlink(temporaryPath).catch(() => undefined);
      }
    }
  }

  async ensureDirectory(relativeDirectory: string): Promise<void> {
    const normalized = normalizeRelativePath(relativeDirectory);
    const absoluteDirectory = await this.resolveWithoutSymlinks(normalized);

    try {
      await mkdir(absoluteDirectory, { recursive: true });
      // Revalida depois do mkdir para detectar links simbólicos criados entretanto.
      await this.resolveWithoutSymlinks(normalized);
    } catch (error) {
      throw mapFsError(error, normalized);
    }
  }

  async renameFile(relativePath: string, newName: string): Promise<void> {
    const normalized = normalizeRelativePath(relativePath);
    assertSupportedFile(normalized);
    if (!isValidFileName(newName)) {
      throw new WorkspaceError(
        'invalid_path',
        'O novo nome deve ser um único nome de arquivo, sem separadores ou caracteres inválidos.'
      );
    }

    const slash = normalized.lastIndexOf('/');
    const parent = slash === -1 ? '' : normalized.slice(0, slash);
    const targetRelative = normalizeRelativePath(
      parent === '' ? newName : `${parent}/${newName}`
    );
    assertSupportedFile(targetRelative);

    const absolutePath = await this.resolveWithoutSymlinks(normalized);
    const targetPath = await this.resolveWithoutSymlinks(targetRelative);

    try {
      const info = await lstat(absolutePath);
      if (!info.isFile()) {
        throw new WorkspaceError(
          'invalid_path',
          `O caminho "${normalized}" não aponta para um arquivo.`
        );
      }

      if (targetPath === absolutePath) {
        return;
      }

      const existing = await lstat(targetPath).catch((error: unknown) => {
        if (isErrnoException(error) && error.code === 'ENOENT') {
          return null;
        }
        throw error;
      });
      let caseOnlyRename = false;
      if (existing !== null) {
        const [canonicalSource, canonicalTarget] = await Promise.all([
          realpath(absolutePath),
          realpath(targetPath)
        ]);
        if (canonicalSource !== canonicalTarget) {
          throw new WorkspaceError(
            'conflict',
            `Já existe um arquivo ou pasta com o nome "${newName}" nesta pasta.`
          );
        }
        caseOnlyRename = true;
      }

      // Revalida antes da operação para detectar links simbólicos criados entretanto.
      await this.resolveWithoutSymlinks(normalized);
      await this.resolveWithoutSymlinks(targetRelative);
      if (caseOnlyRename) {
        // Em sistemas de arquivos sem distinção de caixa, o alvo é o próprio
        // arquivo de origem. Publica por um nome temporário para trocar só a caixa.
        const temporaryRenamePath = path.join(
          path.dirname(absolutePath),
          `.${path.basename(absolutePath)}.${randomBytes(6).toString('hex')}.rename.tmp`
        );
        await rename(absolutePath, temporaryRenamePath);
        try {
          await rename(temporaryRenamePath, targetPath);
        } catch (error) {
          await rename(temporaryRenamePath, absolutePath).catch(() => undefined);
          throw error;
        }
      } else {
        await rename(absolutePath, targetPath);
      }
    } catch (error) {
      throw mapFsError(error, normalized);
    }
  }

  async deleteFile(relativePath: string): Promise<void> {
    const normalized = normalizeRelativePath(relativePath);
    assertSupportedFile(normalized);
    const absolutePath = await this.resolveWithoutSymlinks(normalized);

    try {
      const info = await lstat(absolutePath);
      if (!info.isFile()) {
        throw new WorkspaceError(
          'invalid_path',
          `O caminho "${normalized}" não aponta para um arquivo.`
        );
      }
      await unlink(absolutePath);
    } catch (error) {
      throw mapFsError(error, normalized);
    }
  }

  /**
   * Remove apenas um setor reconhecido em `projetos/<slug>`.
   * A operação é serializada para impedir que dois pedidos concorrentes
   * removam os últimos setores ao mesmo tempo.
   */
  async deleteProject(slug: string): Promise<void> {
    if (!isValidSlug(slug)) {
      throw new WorkspaceError('invalid_path', 'Slug de setor inválido.');
    }

    const operation = this.deleteQueue.then(
      () => this.performDeleteProject(slug),
      () => this.performDeleteProject(slug)
    );
    this.deleteQueue = operation.then(
      () => undefined,
      () => undefined
    );
    return operation;
  }

  private async performDeleteProject(slug: string): Promise<void> {
    const projectsRelative = PROJECTS_DIRECTORY;
    const targetRelative = projectRootPath(slug);
    const projectsPath = await this.resolveWithoutSymlinks(projectsRelative);
    const targetPath = await this.resolveWithoutSymlinks(targetRelative);

    try {
      const projectsInfo = await lstat(projectsPath);
      if (!projectsInfo.isDirectory() || projectsInfo.isSymbolicLink()) {
        throw new WorkspaceError('invalid_path', 'A pasta de setores não é um diretório válido.');
      }

      const targetInfo = await lstat(targetPath);
      if (!targetInfo.isDirectory() || targetInfo.isSymbolicLink()) {
        throw new WorkspaceError(
          'invalid_path',
          `O caminho "${targetRelative}" não aponta para um setor.`
        );
      }

      const [realProjects, realTarget] = await Promise.all([
        realpath(projectsPath),
        realpath(targetPath)
      ]);
      if (
        path.dirname(realTarget) !== realProjects ||
        path.basename(realTarget) !== slug
      ) {
        throw new WorkspaceError('invalid_path', 'O setor está fora da pasta de setores.');
      }

      if (!(await this.hasValidManifest(targetPath))) {
        throw new WorkspaceError(
          'invalid_path',
          `A pasta "${targetRelative}" não contém um setor válido.`
        );
      }

      let otherSectors = 0;
      for (const dirent of await readdir(projectsPath, { withFileTypes: true })) {
        if (dirent.name === slug || !dirent.isDirectory() || !isValidSlug(dirent.name)) {
          continue;
        }
        const childPath = path.join(projectsPath, dirent.name);
        const childInfo = await lstat(childPath);
        if (childInfo.isSymbolicLink()) {
          continue;
        }
        if (await this.hasValidManifest(childPath)) {
          otherSectors += 1;
        }
      }
      if (otherSectors === 0) {
        throw new WorkspaceError(
          'conflict',
          'O último setor não pode ser excluído. Crie outro setor antes.'
        );
      }

      await rm(targetPath, { recursive: true, force: false });
    } catch (error) {
      throw mapFsError(error, targetRelative);
    }
  }

  private async hasValidManifest(projectDirectory: string): Promise<boolean> {
    try {
      const raw = await readFile(path.join(projectDirectory, PROJECT_MANIFEST_FILE), 'utf8');
      return parseProjectManifest(JSON.parse(raw) as unknown) !== null;
    } catch {
      return false;
    }
  }

  /**
   * Verifica cada segmento existente do caminho com lstat, sem seguir links
   * simbólicos. Segmentos ainda inexistentes são permitidos para que a
   * escrita possa criar diretórios intermediários.
   */
  private async resolveWithoutSymlinks(relativePath: string): Promise<string> {
    if (relativePath === '') {
      return this.root;
    }

    const segments = relativePath.split('/');
    let current = this.root;

    for (const segment of segments) {
      current = path.join(current, segment);
      try {
        const info = await lstat(current);
        if (info.isSymbolicLink()) {
          throw new WorkspaceError(
            'invalid_path',
            'Links simbólicos não são permitidos dentro do workspace.'
          );
        }
      } catch (error) {
        if (error instanceof WorkspaceError) {
          throw error;
        }
        if (isErrnoException(error) && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) {
          break;
        }
        throw mapFsError(error, relativePath);
      }
    }

    const target = path.resolve(this.root, ...segments);
    if (target !== this.root && !target.startsWith(`${this.root}${path.sep}`)) {
      throw new WorkspaceError('invalid_path', 'O caminho escapa da raiz do workspace.');
    }
    return target;
  }
}
