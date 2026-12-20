import {
  ProjectIndex,
  buildLinkResolver,
  type IndexSourceFile,
  type IndexedFile,
  type ProjectIndexSnapshot
} from '@nebula/core-indexer';
import {
  MAX_ATTACHMENT_BYTES,
  addImageBlock,
  applyBoardMutation,
  attachmentContentType,
  composeFileNameForRename,
  parseBoardFile,
  parseKanbanFile,
  projectFilePath,
  projectRootPath,
  slugify,
  splitFileNameForRename,
  updateContentForFileRename,
  type ProjectFileKind
} from '@nebula/shared';
import { loadProjectSources } from '#lib/index/loadProjectSources.ts';
import type { StorageAdapter } from '#lib/storage/index.ts';
import {
  inspectKanbanSources,
  planExtractedNote,
  planKanbanCard,
  planNoteFromTarget,
  toFileDescriptors,
  wikilinkTargetTitle,
  type KanbanSource,
  type KanbanTargetInfo
} from './noteOperations';
import { buildNewArtifact } from './templates';

export type SessionStatus = 'idle' | 'loading' | 'ready' | 'error';
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';
export type NoteActionKind = 'extract' | 'kanban' | 'link';
export type FileOperationKind = 'rename' | 'delete' | 'image';

export type NoteActionResult =
  | { ok: true; message: string; path?: string }
  | { ok: false; message: string };

export type FileActionResult =
  | { ok: true; message: string; path: string | null }
  | { ok: false; message: string };

export interface SelectionRange {
  from: number;
  to: number;
}

export interface BoardImagePlacement {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type BoardImageResult =
  | { ok: true; ref: string; blockId: string }
  | { ok: false; message: string };

interface PendingWrite {
  slug: string;
  path: string;
  content: string;
}

const SAVE_DEBOUNCE_MS = 500;
const EMPTY_SNAPSHOT: ProjectIndexSnapshot = { files: [], tags: [] };

function describeError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.length > 0 ? error.message : fallback;
}

function uniqueAttachmentRef(fileName: string, existingNames: Iterable<string>): string | null {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0) {
    return null;
  }
  const extension = fileName.slice(dot).toLowerCase();
  if (attachmentContentType(`imagem${extension}`) === null) {
    return null;
  }
  const base = slugify(fileName.slice(0, dot), 'imagem');
  const taken = new Set([...existingNames].map((name) => name.toLowerCase()));
  let candidate = `anexos/${base}${extension}`;
  let counter = 1;
  while (taken.has(candidate.slice('anexos/'.length))) {
    counter += 1;
    if (counter > 10_000) {
      return null;
    }
    candidate = `anexos/${base}-${counter}${extension}`;
  }
  return candidate;
}

/**
 * Sessão do projecto activo: índice em memória, selecção, filtro de tag,
 * rascunho da nota e gravação optimista com debounce.
 */
export class ProjectSession {
  status = $state<SessionStatus>('idle');
  error = $state<string | null>(null);
  snapshot = $state<ProjectIndexSnapshot>(EMPTY_SNAPSHOT);
  selectedPath = $state<string | null>(null);
  tagFilter = $state<string | null>(null);
  draftContent = $state('');
  saveStatus = $state<SaveStatus>('idle');
  saveError = $state<string | null>(null);
  creatingKind = $state<ProjectFileKind | null>(null);
  actionError = $state<string | null>(null);
  noteActionBusy = $state<NoteActionKind | null>(null);
  fileOperationBusy = $state<FileOperationKind | null>(null);

  private indexer = new ProjectIndex();
  private sources = new Map<string, IndexSourceFile>();
  private slug: string | null = null;
  private pendingWrite: PendingWrite | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<boolean> | null = null;
  private activationToken = 0;

  constructor(private readonly storage: StorageAdapter) {}

  get selectedFile(): IndexedFile | null {
    const path = this.selectedPath;
    if (path === null) {
      return null;
    }
    return this.snapshot.files.find((file) => file.path === path) ?? null;
  }

  async activate(slug: string): Promise<void> {
    if (this.fileOperationBusy !== null) {
      throw new Error('Aguarde a operação de ficheiro terminar.');
    }
    const flushed = await this.flushPendingSave();
    if (!flushed) {
      throw new Error(this.saveError ?? 'Existe um ficheiro por guardar. Tente novamente.');
    }

    const token = ++this.activationToken;
    this.slug = slug;
    this.resetSession();
    this.status = 'loading';

    try {
      const sources = await loadProjectSources(this.storage, slug);
      if (token !== this.activationToken) {
        return;
      }
      this.installSources(sources);
      this.status = 'ready';
    } catch (error) {
      if (token !== this.activationToken) {
        return;
      }
      this.status = 'error';
      this.error = describeError(error, 'Não foi possível carregar os ficheiros do projecto.');
    }
  }

  async deactivate(): Promise<void> {
    if (this.fileOperationBusy !== null) {
      throw new Error('Aguarde a operação de ficheiro terminar.');
    }
    const flushed = await this.flushPendingSave();
    if (!flushed) {
      throw new Error(this.saveError ?? 'Existe um ficheiro por guardar. Tente novamente.');
    }
    this.activationToken += 1;
    this.slug = null;
    this.resetSession();
    this.status = 'idle';
  }

  async refresh(): Promise<void> {
    const slug = this.slug;
    if (slug === null || this.noteActionBusy !== null || this.fileOperationBusy !== null) {
      return;
    }

    const flushed = await this.flushPendingSave();
    if (!flushed) {
      return;
    }

    const token = ++this.activationToken;
    const previousSelection = this.selectedPath;
    const previousTag = this.tagFilter;
    this.status = 'loading';
    this.error = null;
    this.actionError = null;

    try {
      const sources = await loadProjectSources(this.storage, slug);
      if (token !== this.activationToken || this.slug !== slug) {
        return;
      }
      this.installSources(sources);

      if (previousSelection !== null && this.snapshot.files.some((file) => file.path === previousSelection)) {
        this.selectedPath = previousSelection;
        const selected = this.selectedFile;
        if (selected?.kind === 'note') {
          this.draftContent = this.sources.get(previousSelection)?.content ?? '';
        }
      } else {
        this.selectedPath = null;
        this.draftContent = '';
      }

      if (previousTag !== null && !this.snapshot.tags.some((tag) => tag.tag === previousTag)) {
        this.tagFilter = null;
      }

      this.saveStatus = 'idle';
      this.saveError = null;
      this.status = 'ready';
    } catch (error) {
      if (token !== this.activationToken) {
        return;
      }
      this.status = 'error';
      this.error = describeError(error, 'Não foi possível actualizar os ficheiros do projecto.');
    }
  }

  async selectFile(path: string): Promise<boolean> {
    if (
      this.status !== 'ready' ||
      this.noteActionBusy !== null ||
      this.fileOperationBusy !== null
    ) {
      return false;
    }
    if (path === this.selectedPath) {
      return true;
    }
    const target = this.snapshot.files.find((file) => file.path === path);
    if (!target) {
      return false;
    }

    const flushed = await this.flushPendingSave();
    if (!flushed) {
      return false;
    }

    this.selectedPath = path;
    this.draftContent = target.kind === 'note' ? (this.sources.get(path)?.content ?? '') : '';
    this.saveStatus = 'idle';
    this.saveError = null;
    return true;
  }

  /** Conteúdo mais recente em memória, incluindo edições ainda no debounce. */
  getSourceContent(path: string): string | null {
    return this.sources.get(path)?.content ?? null;
  }

  editNote(content: string): void {
    if (this.fileOperationBusy !== null) {
      return;
    }
    const slug = this.slug;
    const path = this.selectedPath;
    const file = this.selectedFile;
    if (slug === null || path === null || file?.kind !== 'note') {
      return;
    }

    this.draftContent = content;
    this.stageContentEdit(slug, path, 'note', content, file.modifiedAt);
  }

  /**
   * Atualiza o kanban selecionado de forma otimista. Rejeita conteúdo que deixe
   * de respeitar o schema, preservando o último estado válido.
   */
  editKanban(path: string, content: string): boolean {
    const slug = this.slug;
    const selectedPath = this.selectedPath;
    const file = this.selectedFile;
    if (
      slug === null ||
      this.status !== 'ready' ||
      this.fileOperationBusy !== null ||
      selectedPath === null ||
      selectedPath !== path ||
      file?.kind !== 'kanban'
    ) {
      return false;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      return false;
    }
    if (parseKanbanFile(parsed) === null) {
      return false;
    }

    this.stageContentEdit(slug, path, 'kanban', content, file.modifiedAt);
    return true;
  }

  /**
   * Atualiza o canvas selecionado de forma otimista. Rejeita conteúdo que
   * deixe de respeitar o schema, preservando o último estado válido.
   */
  editBoard(path: string, content: string): boolean {
    const slug = this.slug;
    const selectedPath = this.selectedPath;
    const file = this.selectedFile;
    if (
      slug === null ||
      this.status !== 'ready' ||
      this.fileOperationBusy !== null ||
      selectedPath === null ||
      selectedPath !== path ||
      file?.kind !== 'board'
    ) {
      return false;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      return false;
    }
    if (parseBoardFile(parsed) === null) {
      return false;
    }

    this.stageContentEdit(slug, path, 'board', content, file.modifiedAt);
    return true;
  }

  /**
   * Grava uma imagem em `anexos/`, cria o bloco `image` no board ativo e
   * atualiza o índice de forma otimista. A escrita do anexo acontece antes
   * da atualização do board para nunca referenciar um ficheiro inexistente.
   */
  async addBoardImage(file: File, placement: BoardImagePlacement): Promise<BoardImageResult> {
    const slug = this.slug;
    const path = this.selectedPath;
    const token = this.activationToken;
    if (
      slug === null ||
      this.status !== 'ready' ||
      path === null ||
      this.sources.get(path)?.kind !== 'board'
    ) {
      return { ok: false, message: 'Não há um canvas ativo para receber a imagem.' };
    }
    if (
      this.fileOperationBusy !== null ||
      this.creatingKind !== null ||
      this.noteActionBusy !== null
    ) {
      return { ok: false, message: 'Já existe uma operação em andamento.' };
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      return { ok: false, message: 'A imagem excede o limite de 10 MiB.' };
    }

    this.fileOperationBusy = 'image';
    try {
      const flushed = await this.flushPendingSave();
      if (!flushed) {
        return {
          ok: false,
          message: this.saveError ?? 'Não foi possível guardar o canvas antes de adicionar a imagem.'
        };
      }
      if (token !== this.activationToken || this.slug !== slug || this.selectedPath !== path) {
        return { ok: false, message: 'O projeto ou o canvas mudou durante o envio da imagem.' };
      }

      const directory = `${projectRootPath(slug)}/anexos`;
      await this.storage.ensureDirectory(directory);
      const entries = await this.storage.list(directory);
      const ref = uniqueAttachmentRef(
        file.name,
        entries.map((entry) => entry.name)
      );
      if (ref === null) {
        return {
          ok: false,
          message: 'Use uma imagem PNG, JPEG, WEBP ou GIF com um nome de ficheiro válido.'
        };
      }

      await this.storage.writeBinary(projectFilePath(slug, ref), file);

      if (token !== this.activationToken || this.slug !== slug || this.selectedPath !== path) {
        return { ok: false, message: 'O projeto mudou durante o envio da imagem.' };
      }

      const raw = this.sources.get(path)?.content;
      if (raw === undefined) {
        return { ok: false, message: 'O conteúdo do canvas não está disponível.' };
      }

      let blockId: string | null = null;
      const next = applyBoardMutation(raw, (board) => {
        const added = addImageBlock(board, ref, placement);
        blockId = added.blockId;
        return added.board;
      });
      if (next === null || blockId === null) {
        return { ok: false, message: 'Não foi possível inserir a imagem no canvas.' };
      }

      this.stageContentEdit(slug, path, 'board', next, new Date().toISOString());
      return { ok: true, ref, blockId };
    } catch (error) {
      return {
        ok: false,
        message: describeError(error, 'Não foi possível gravar a imagem em anexos/.')
      };
    } finally {
      if (this.fileOperationBusy === 'image') {
        this.fileOperationBusy = null;
      }
    }
  }

  /** Lê um anexo do projeto ativo, restrito à pasta `anexos/`. */
  async readAttachment(relativePath: string): Promise<Blob> {
    const slug = this.slug;
    if (slug === null || this.status !== 'ready') {
      throw new Error('Não há um projeto ativo para ler o anexo.');
    }
    const clean = relativePath.trim();
    const segments = clean.split('/');
    if (
      segments[0] !== 'anexos' ||
      segments.length < 2 ||
      clean.includes('\\') ||
      segments.some((segment) => segment === '' || segment === '.' || segment === '..')
    ) {
      throw new Error('Caminho de anexo inválido.');
    }
    return this.storage.readBinary(projectFilePath(slug, clean));
  }

  private stageContentEdit(
    slug: string,
    path: string,
    kind: ProjectFileKind,
    content: string,
    modifiedAt: string | undefined
  ): void {
    const source: IndexSourceFile = {
      path,
      kind,
      content,
      ...(modifiedAt !== undefined ? { modifiedAt } : {})
    };
    this.sources.set(path, source);
    this.snapshot = this.indexer.upsertFile(source);
    this.dropStaleTagFilter();

    this.pendingWrite = { slug, path, content };
    this.saveStatus = 'saving';
    this.saveError = null;

    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
    }
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flushPendingSave();
    }, SAVE_DEBOUNCE_MS);
  }

  /** Grava imediatamente qualquer edição pendente. Devolve false se a gravação falhar. */
  async flushPendingSave(): Promise<boolean> {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }

    if (this.inFlight !== null) {
      const ok = await this.inFlight;
      if (!ok) {
        return false;
      }
      if (this.pendingWrite !== null) {
        return this.flushPendingSave();
      }
      return true;
    }

    const job = this.pendingWrite;
    if (job === null) {
      return true;
    }

    this.pendingWrite = null;
    this.saveStatus = 'saving';

    const run = (async (): Promise<boolean> => {
      try {
        await this.storage.writeText(projectFilePath(job.slug, job.path), job.content);
        if (this.slug === job.slug && this.pendingWrite === null) {
          this.saveStatus = 'saved';
          this.saveError = null;
        }
        return true;
      } catch (error) {
        if (this.slug === job.slug) {
          if (this.pendingWrite === null) {
            this.pendingWrite = job;
          }
          this.saveStatus = 'error';
          this.saveError = describeError(error, 'Não foi possível guardar o ficheiro.');
        }
        return false;
      } finally {
        this.inFlight = null;
      }
    })();

    this.inFlight = run;
    return run;
  }

  async createFile(kind: ProjectFileKind): Promise<boolean> {
    const slug = this.slug;
    if (
      slug === null ||
      this.status !== 'ready' ||
      this.creatingKind !== null ||
      this.noteActionBusy !== null ||
      this.fileOperationBusy !== null
    ) {
      return false;
    }

    this.actionError = null;
    const flushed = await this.flushPendingSave();
    if (!flushed) {
      this.actionError = 'Guarde ou corrija o ficheiro actual antes de criar outro.';
      return false;
    }

    this.creatingKind = kind;
    const token = this.activationToken;

    try {
      const artifact = buildNewArtifact(kind, this.snapshot.files.map((file) => file.path));
      await this.storage.writeText(projectFilePath(slug, artifact.path), artifact.content);

      if (token !== this.activationToken || this.slug !== slug) {
        return false;
      }

      const source: IndexSourceFile = {
        path: artifact.path,
        kind: artifact.kind,
        content: artifact.content,
        modifiedAt: new Date().toISOString()
      };
      this.sources.set(source.path, source);
      this.snapshot = this.indexer.upsertFile(source);
      this.selectedPath = source.path;
      this.draftContent = kind === 'note' ? artifact.content : '';
      this.saveStatus = 'idle';
      this.saveError = null;
      return true;
    } catch (error) {
      this.actionError = describeError(error, 'Não foi possível criar o ficheiro.');
      return false;
    } finally {
      if (this.creatingKind === kind) {
        this.creatingKind = null;
      }
    }
  }

  /**
   * Renomeia um arquivo na mesma pasta, preservando a extensão do tipo e o conteúdo.
   * Grava edições pendentes antes e só altera o índice após sucesso no disco.
   */
  async renameFile(path: string, rawBaseName: string): Promise<FileActionResult> {
    const slug = this.slug;
    const token = this.activationToken;
    if (this.status !== 'ready' || slug === null) {
      return { ok: false, message: 'O projeto ainda não está pronto para renomear arquivos.' };
    }
    if (
      this.fileOperationBusy !== null ||
      this.creatingKind !== null ||
      this.noteActionBusy !== null
    ) {
      return { ok: false, message: 'Já existe uma operação em andamento.' };
    }

    const file = this.snapshot.files.find((entry) => entry.path === path);
    if (!file) {
      return { ok: false, message: 'O arquivo não existe mais no projeto.' };
    }

    const slash = path.lastIndexOf('/');
    const directory = slash === -1 ? '' : path.slice(0, slash);
    const fileName = slash === -1 ? path : path.slice(slash + 1);
    const parts = splitFileNameForRename(fileName, file.kind);
    if (parts === null) {
      return { ok: false, message: 'Não foi possível identificar a extensão do arquivo.' };
    }

    const newName = composeFileNameForRename(parts, rawBaseName);
    if (newName === null) {
      return {
        ok: false,
        message: 'Informe um nome válido, não vazio e sem separadores ou caracteres inválidos.'
      };
    }
    if (newName === fileName) {
      return { ok: true, path, message: 'O nome do arquivo não mudou.' };
    }

    const newPath = directory === '' ? newName : `${directory}/${newName}`;
    const normalizedNewPath = newPath.toLowerCase();
    const duplicate = this.snapshot.files.some(
      (entry) => entry.path !== path && entry.path.toLowerCase() === normalizedNewPath
    );
    if (duplicate) {
      return {
        ok: false,
        message: `Já existe um arquivo com o nome “${newName}” nesta pasta.`
      };
    }

    this.fileOperationBusy = 'rename';
    try {
      const flushed = await this.flushPendingSave();
      if (!flushed) {
        return {
          ok: false,
          message: this.saveError ?? 'Não foi possível guardar o arquivo antes de renomear.'
        };
      }
      if (token !== this.activationToken || this.slug !== slug) {
        return { ok: false, message: 'O projeto mudou durante a operação.' };
      }

      const source = this.sources.get(path);
      if (!source) {
        return { ok: false, message: 'O arquivo não está disponível no índice do projeto.' };
      }

      const renamedParts = splitFileNameForRename(newName, file.kind);
      if (renamedParts === null) {
        return { ok: false, message: 'Não foi possível identificar a extensão do arquivo.' };
      }
      const updatedContent = updateContentForFileRename(
        source.content,
        file.kind,
        renamedParts.baseName
      );
      const oldDiskPath = projectFilePath(slug, path);
      const newDiskPath = projectFilePath(slug, newPath);

      try {
        await this.storage.renameFile(oldDiskPath, newName);
      } catch (error) {
        return { ok: false, message: describeError(error, 'Não foi possível renomear o arquivo.') };
      }

      let nextContent = source.content;
      let contentUpdated = false;
      let titleUpdateFailed = false;

      if (updatedContent.changed) {
        try {
          await this.storage.writeText(newDiskPath, updatedContent.content);
          nextContent = updatedContent.content;
          contentUpdated = true;
        } catch (error) {
          try {
            await this.storage.renameFile(newDiskPath, fileName);
            return {
              ok: false,
              message: describeError(
                error,
                'Não foi possível atualizar o título do arquivo; o rename foi desfeito.'
              )
            };
          } catch {
            // Sem rollback possível, o índice acompanha o arquivo já renomeado no disco.
            titleUpdateFailed = true;
          }
        }
      }

      if (token !== this.activationToken || this.slug !== slug) {
        return { ok: false, message: 'O projeto mudou durante a operação.' };
      }

      const moved: IndexSourceFile = {
        ...source,
        path: newPath,
        content: nextContent,
        ...(contentUpdated ? { modifiedAt: new Date().toISOString() } : {})
      };
      this.sources.delete(path);
      this.sources.set(newPath, moved);
      this.indexer.removeFile(path);
      this.snapshot = this.indexer.upsertFile(moved);
      this.dropStaleTagFilter();

      if (this.selectedPath === path) {
        this.selectedPath = newPath;
      }

      return {
        ok: true,
        path: newPath,
        message: titleUpdateFailed
          ? `Arquivo renomeado para “${newName}”, mas não foi possível atualizar o título interno.`
          : `Arquivo renomeado para “${newName}”.`
      };
    } finally {
      if (this.fileOperationBusy === 'rename') {
        this.fileOperationBusy = null;
      }
    }
  }

  /**
   * Exclui um arquivo do disco e do índice. Se for o arquivo aberto, limpa a seleção
   * e o rascunho sem gravar alterações posteriores à exclusão.
   */
  async deleteFile(path: string): Promise<FileActionResult> {
    const slug = this.slug;
    const token = this.activationToken;
    if (this.status !== 'ready' || slug === null) {
      return { ok: false, message: 'O projeto ainda não está pronto para excluir arquivos.' };
    }
    if (
      this.fileOperationBusy !== null ||
      this.creatingKind !== null ||
      this.noteActionBusy !== null
    ) {
      return { ok: false, message: 'Já existe uma operação em andamento.' };
    }
    if (!this.snapshot.files.some((entry) => entry.path === path)) {
      return { ok: false, message: 'O arquivo não existe mais no projeto.' };
    }

    this.fileOperationBusy = 'delete';
    try {
      const flushed = await this.flushPendingSave();
      if (!flushed) {
        return {
          ok: false,
          message: this.saveError ?? 'Não foi possível guardar o arquivo antes de excluir.'
        };
      }
      if (token !== this.activationToken || this.slug !== slug) {
        return { ok: false, message: 'O projeto mudou durante a operação.' };
      }

      try {
        await this.storage.deleteFile(projectFilePath(slug, path));
      } catch (error) {
        return { ok: false, message: describeError(error, 'Não foi possível excluir o arquivo.') };
      }

      if (token !== this.activationToken || this.slug !== slug) {
        return { ok: false, message: 'O projeto mudou durante a operação.' };
      }

      this.sources.delete(path);
      this.snapshot = this.indexer.removeFile(path);
      this.dropStaleTagFilter();

      if (this.selectedPath === path) {
        this.selectedPath = null;
        this.draftContent = '';
        if (this.pendingWrite?.path === path) {
          this.pendingWrite = null;
        }
        this.saveStatus = 'idle';
        this.saveError = null;
      }

      return { ok: true, path: null, message: 'Arquivo excluído.' };
    } finally {
      if (this.fileOperationBusy === 'delete') {
        this.fileOperationBusy = null;
      }
    }
  }

  /**
   * Resolve um wikilink contra o snapshot atual. Destinos existentes são abertos;
   * links ambíguos apenas avisam; links inexistentes criam uma nota em `notas/`.
   */
  async openWikilink(target: string): Promise<NoteActionResult> {
    const cleanTarget = target.trim();
    if (cleanTarget.length === 0) {
      return this.failNoteAction('O wikilink está vazio.');
    }
    if (this.status !== 'ready') {
      return this.failNoteAction('O projeto ainda não está pronto para abrir links.');
    }
    if (this.fileOperationBusy !== null) {
      return this.failNoteAction('Aguarde a operação de ficheiro terminar.');
    }

    const resolution = buildLinkResolver(toFileDescriptors(this.snapshot.files))(cleanTarget);

    if (resolution.status === 'ambiguous') {
      return this.failNoteAction(
        `Wikilink ambíguo: “${cleanTarget}” corresponde a ${resolution.candidates.length} ficheiros. Use um caminho mais específico.`
      );
    }

    if (resolution.status === 'resolved' && resolution.targetPath !== null) {
      const opened = await this.selectFile(resolution.targetPath);
      if (!opened) {
        return this.failNoteAction(
          this.saveError ?? 'Não foi possível abrir o destino do wikilink.'
        );
      }
      return { ok: true, message: '' };
    }

    if (
      this.noteActionBusy !== null ||
      this.creatingKind !== null ||
      this.fileOperationBusy !== null
    ) {
      return this.failNoteAction('Já existe uma operação em andamento.');
    }

    const slug = this.slug;
    const token = this.activationToken;
    if (slug === null) {
      return this.failNoteAction('Não há um projeto ativo para criar a nota.');
    }

    this.noteActionBusy = 'link';

    try {
      // A nota atual pode ter edições ainda no debounce; grava-as antes de criar/abrir outra.
      if (!(await this.flushPendingSave())) {
        return this.failNoteAction(
          this.saveError ?? 'Não foi possível guardar a nota atual antes de criar o destino.'
        );
      }
      if (token !== this.activationToken || this.slug !== slug) {
        return this.failNoteAction('O projeto mudou durante a abertura do wikilink.');
      }

      // Outra alteração pode ter criado o destino durante o flush.
      const latestResolution = buildLinkResolver(
        toFileDescriptors(this.snapshot.files)
      )(cleanTarget);
      if (latestResolution.status === 'ambiguous') {
        return this.failNoteAction(
          `Wikilink ambíguo: “${cleanTarget}” corresponde a ${latestResolution.candidates.length} ficheiros. Use um caminho mais específico.`
        );
      }
      if (latestResolution.status === 'resolved' && latestResolution.targetPath !== null) {
        this.noteActionBusy = null;
        const opened = await this.selectFile(latestResolution.targetPath);
        if (!opened) {
          return this.failNoteAction(
            this.saveError ?? 'Não foi possível abrir o destino do wikilink.'
          );
        }
        return { ok: true, message: '' };
      }

      let derivedTitle: string;
      try {
        derivedTitle = wikilinkTargetTitle(cleanTarget);
      } catch (error) {
        return this.failNoteAction(
          describeError(error, 'Não foi possível derivar um título para o novo wikilink.')
        );
      }

      // Alvos com caminho podem continuar sem resolução directa; se o título
      // derivado já existir, abre essa nota em vez de criar duplicados.
      const fallbackResolution = buildLinkResolver(
        toFileDescriptors(this.snapshot.files)
      )(derivedTitle);
      if (fallbackResolution.status === 'resolved' && fallbackResolution.targetPath !== null) {
        this.noteActionBusy = null;
        const opened = await this.selectFile(fallbackResolution.targetPath);
        if (!opened) {
          return this.failNoteAction(
            this.saveError ?? 'Não foi possível abrir o destino do wikilink.'
          );
        }
        return { ok: true, message: '' };
      }

      let plan;
      try {
        plan = planNoteFromTarget(cleanTarget, toFileDescriptors(this.snapshot.files));
      } catch (error) {
        return this.failNoteAction(
          describeError(error, 'Não foi possível derivar um título para o novo wikilink.')
        );
      }

      try {
        await this.storage.writeText(projectFilePath(slug, plan.path), plan.content);
      } catch (error) {
        return this.failNoteAction(
          describeError(error, 'Não foi possível criar a nota do wikilink.')
        );
      }

      if (token !== this.activationToken || this.slug !== slug) {
        return this.failNoteAction(
          'O projeto mudou durante a criação da nota. Verifique as notas do projeto anterior.'
        );
      }

      const source: IndexSourceFile = {
        path: plan.path,
        kind: 'note',
        content: plan.content,
        modifiedAt: new Date().toISOString()
      };
      this.sources.set(source.path, source);
      this.snapshot = this.indexer.upsertFile(source);
      this.dropStaleTagFilter();

      this.selectedPath = plan.path;
      this.draftContent = plan.content;
      this.pendingWrite = null;
      this.saveStatus = 'saved';
      this.saveError = null;

      return {
        ok: true,
        path: plan.path,
        message: `Nota “${plan.title}” criada e aberta.`
      };
    } catch (error) {
      return this.failNoteAction(
        describeError(error, 'Não foi possível abrir ou criar a nota do wikilink.')
      );
    } finally {
      if (token === this.activationToken && this.noteActionBusy === 'link') {
        this.noteActionBusy = null;
      }
    }
  }

  /** Primeiro kanban válido do projeto com uma coluna disponível, se existir. */
  getKanbanTargetInfo(): KanbanTargetInfo {
    return inspectKanbanSources(this.getKanbanSources());
  }

  /**
   * Extrai a seleção atual para uma nova nota. A nota de origem é gravada com o
   * wikilink no lugar da seleção e a nova nota passa a ser a nota ativa.
   */
  async extractSelectionToNote(range: SelectionRange): Promise<NoteActionResult> {
    const slug = this.slug;
    const path = this.selectedPath;
    const file = this.selectedFile;
    const token = this.activationToken;

    if (this.status !== 'ready' || slug === null || path === null || file?.kind !== 'note') {
      return this.failNoteAction('Não há uma nota ativa para receber a extração.');
    }
    if (
      this.noteActionBusy !== null ||
      this.creatingKind !== null ||
      this.fileOperationBusy !== null
    ) {
      return this.failNoteAction('Já existe uma operação em andamento.');
    }

    const content = this.draftContent;
    const { from, to } = range;
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 0 ||
      to > content.length ||
      from >= to
    ) {
      return this.failNoteAction('A seleção é inválida. Selecione novamente o texto.');
    }
    const selectionText = content.slice(from, to);
    if (selectionText.trim().length === 0) {
      return this.failNoteAction('Selecione um texto para extrair.');
    }

    this.noteActionBusy = 'extract';
    this.actionError = null;

    try {
      if (!(await this.flushPendingSave())) {
        return this.failNoteAction(this.saveError ?? 'Não foi possível guardar a nota antes de extrair.');
      }
      const current = this.verifyNoteUnchanged(token, slug, path, content);
      if (current !== null) {
        return this.failNoteAction(current);
      }

      let plan;
      try {
        plan = planExtractedNote(selectionText, toFileDescriptors(this.snapshot.files));
      } catch (error) {
        return this.failNoteAction(describeError(error, 'Não foi possível preparar a nova nota.'));
      }

      const updatedOrigin = `${content.slice(0, from)}${plan.linkText}${content.slice(to)}`;
      const newDiskPath = projectFilePath(slug, plan.path);
      const originDiskPath = projectFilePath(slug, path);

      try {
        await this.storage.writeText(newDiskPath, plan.content);
        try {
          await this.storage.writeText(originDiskPath, updatedOrigin);
        } catch (error) {
          try {
            await this.storage.deleteFile(newDiskPath);
          } catch {
            // A falha original é mais relevante; o ficheiro poderá ser removido manualmente.
          }
          throw error;
        }
      } catch (error) {
        return this.failNoteAction(
          describeError(error, 'Não foi possível gravar a nota extraída e a nota de origem.')
        );
      }

      if (token !== this.activationToken || this.slug !== slug) {
        return {
          ok: false,
          message: 'O projeto mudou durante a extração. Verifique as notas do projeto anterior.'
        };
      }

      const now = new Date().toISOString();
      const originSource: IndexSourceFile = {
        path,
        kind: 'note',
        content: updatedOrigin,
        modifiedAt: now
      };
      const newSource: IndexSourceFile = {
        path: plan.path,
        kind: 'note',
        content: plan.content,
        modifiedAt: now
      };

      this.sources.set(path, originSource);
      this.sources.set(plan.path, newSource);
      this.indexer.upsertFile(originSource);
      this.snapshot = this.indexer.upsertFile(newSource);
      this.dropStaleTagFilter();

      if (this.selectedPath !== path || this.draftContent !== content) {
        return {
          ok: true,
          path: plan.path,
          message: `Nota “${plan.title}” criada e wikilink inserido na nota de origem.`
        };
      }

      this.selectedPath = plan.path;
      this.draftContent = plan.content;
      this.pendingWrite = null;
      this.saveStatus = 'saved';
      this.saveError = null;
      return {
        ok: true,
        path: plan.path,
        message: `Nota “${plan.title}” criada e aberta.`
      };
    } catch (error) {
      return this.failNoteAction(
        describeError(error, 'Não foi possível extrair a seleção para uma nova nota.')
      );
    } finally {
      if (token === this.activationToken && this.noteActionBusy === 'extract') {
        this.noteActionBusy = null;
      }
    }
  }

  /** Adiciona a seleção como card no primeiro kanban válido, sem abrir o módulo Kanban. */
  async sendSelectionToKanban(range: SelectionRange): Promise<NoteActionResult> {
    const slug = this.slug;
    const path = this.selectedPath;
    const file = this.selectedFile;
    const token = this.activationToken;

    if (this.status !== 'ready' || slug === null || path === null || file?.kind !== 'note') {
      return this.failNoteAction('Não há uma nota ativa de onde enviar o card.');
    }
    if (
      this.noteActionBusy !== null ||
      this.creatingKind !== null ||
      this.fileOperationBusy !== null
    ) {
      return this.failNoteAction('Já existe uma operação em andamento.');
    }

    const content = this.draftContent;
    const { from, to } = range;
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 0 ||
      to > content.length ||
      from >= to
    ) {
      return this.failNoteAction('A seleção é inválida. Selecione novamente o texto.');
    }
    const selectionText = content.slice(from, to);
    if (selectionText.trim().length === 0) {
      return this.failNoteAction('Selecione um texto para enviar ao kanban.');
    }

    this.noteActionBusy = 'kanban';
    this.actionError = null;

    try {
      if (!(await this.flushPendingSave())) {
        return this.failNoteAction(this.saveError ?? 'Não foi possível guardar a nota antes de enviar.');
      }
      const current = this.verifyNoteUnchanged(token, slug, path, content);
      if (current !== null) {
        return this.failNoteAction(current);
      }

      const plan = planKanbanCard(selectionText, path, this.getKanbanSources());
      if (!plan.ok) {
        return this.failNoteAction(plan.reason);
      }

      await this.storage.writeText(projectFilePath(slug, plan.kanbanPath), plan.content);

      if (token !== this.activationToken || this.slug !== slug) {
        return {
          ok: false,
          message: 'O projeto mudou durante o envio. Verifique o kanban do projeto anterior.'
        };
      }

      const kanbanSource: IndexSourceFile = {
        path: plan.kanbanPath,
        kind: 'kanban',
        content: plan.content,
        modifiedAt: new Date().toISOString()
      };
      this.sources.set(plan.kanbanPath, kanbanSource);
      this.snapshot = this.indexer.upsertFile(kanbanSource);

      return { ok: true, message: plan.message };
    } catch (error) {
      return this.failNoteAction(
        describeError(error, 'Não foi possível enviar a seleção para o kanban.')
      );
    } finally {
      if (token === this.activationToken && this.noteActionBusy === 'kanban') {
        this.noteActionBusy = null;
      }
    }
  }

  toggleTag(tag: string): void {
    this.tagFilter = this.tagFilter === tag ? null : tag;
  }

  clearTagFilter(): void {
    this.tagFilter = null;
  }

  clearActionError(): void {
    this.actionError = null;
  }

  private failNoteAction(message: string): NoteActionResult {
    return { ok: false, message };
  }

  private verifyNoteUnchanged(
    token: number,
    slug: string,
    path: string,
    content: string
  ): string | null {
    if (token !== this.activationToken || this.slug !== slug) {
      return 'O projeto mudou durante a operação.';
    }
    if (this.selectedPath !== path) {
      return 'A nota ativa mudou durante a operação. Tente novamente.';
    }
    if (this.draftContent !== content) {
      return 'A nota mudou durante a operação. Tente novamente.';
    }
    return null;
  }

  private getKanbanSources(): KanbanSource[] {
    const sources: KanbanSource[] = [];
    for (const [path, source] of this.sources) {
      if (source.kind === 'kanban') {
        sources.push({ path, content: source.content });
      }
    }
    return sources;
  }

  private dropStaleTagFilter(): void {
    if (this.tagFilter !== null && !this.snapshot.tags.some((tag) => tag.tag === this.tagFilter)) {
      this.tagFilter = null;
    }
  }

  private installSources(sources: IndexSourceFile[]): void {
    this.sources = new Map(sources.map((source) => [source.path, source]));
    this.indexer = new ProjectIndex(sources);
    this.snapshot = this.indexer.getSnapshot();
    this.error = null;
  }

  private resetSession(): void {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.pendingWrite = null;
    this.sources = new Map();
    this.indexer = new ProjectIndex();
    this.snapshot = EMPTY_SNAPSHOT;
    this.selectedPath = null;
    this.tagFilter = null;
    this.draftContent = '';
    this.saveStatus = 'idle';
    this.saveError = null;
    this.creatingKind = null;
    this.actionError = null;
    this.noteActionBusy = null;
    this.fileOperationBusy = null;
    this.error = null;
  }
}
