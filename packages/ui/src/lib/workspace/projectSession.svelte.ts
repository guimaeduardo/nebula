import {
  ProjectIndex,
  buildLinkResolver,
  planRenameReferences,
  type IndexSourceFile,
  type IndexedFile,
  type ProjectIndexSnapshot
} from '@nebula/core-indexer';
import {
  CALENDAR_FILE,
  MAX_ATTACHMENT_BYTES,
  addCalendarEvent as createCalendarEvent,
  addCard,
  addImageBlock,
  addPomodoroSession,
  applyBoardMutation,
  applyCalendarMutation,
  applyKanbanMutation,
  attachmentContentType,
  calendarDailyNotePath,
  calendarDateFromDailyNotePath,
  calendarDateKey,
  composeFileNameForRename,
  createEmptyCalendarFile,
  deleteCalendarEvent as removeCalendarEvent,
  isCalendarDateKey,
  parseBoardFile,
  parseCalendarFile,
  parseKanbanFile,
  projectFilePath,
  projectRootPath,
  serializeCalendarFile,
  slugify,
  splitFileNameForRename,
  updateCalendarEvent as patchCalendarEvent,
  updateCard,
  type CalendarEventInput,
  type CalendarEventPatch,
  type CalendarFile,
  type CalendarTaskSnapshot,
  type PomodoroTaskRef,
  type ProjectFileKind
} from '@nebula/shared';
import { formatDate, formatNumber } from '#lib/i18n/formatters.ts';
import { i18n } from '#lib/i18n/i18n.svelte.ts';
import { loadProjectSources } from '#lib/index/loadProjectSources.ts';
import type { StorageAdapter } from '#lib/storage/index.ts';
import { loadProjectCalendar, type LoadedProjectCalendar } from './calendarRepository';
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
import { buildNamedArtifact } from './templates';

export type SessionStatus = 'idle' | 'loading' | 'ready' | 'error';
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';
export type NoteActionKind = 'extract' | 'kanban' | 'link';
export type FileOperationKind = 'rename' | 'delete' | 'image';
export type WorkspaceView = 'file' | 'calendar' | 'graph';

export interface PomodoroSessionRecord {
  completedAt: string;
  durationMinutes: number;
  task: PomodoroTaskRef | null;
}

export type CalendarActionResult =
  | {
      ok: true;
      message: string;
      id?: string;
      path?: string;
      cardId?: string;
      alreadyExisted?: boolean;
    }
  | { ok: false; message: string };

export interface CalendarCardInput {
  dateKey: string;
  kanbanPath: string;
  columnId: string;
  title: string;
}

export type NoteActionResult =
  | { ok: true; message: string; path?: string }
  | { ok: false; message: string };

export interface RenameSummary {
  referencesUpdated: number;
  filesUpdated: number;
  failedFiles: number;
}

export interface StatusNotice {
  id: number;
  tone: 'info' | 'warning';
  message: string;
}

export type FileActionResult =
  | {
      ok: true;
      message: string;
      path: string | null;
      renameSummary?: RenameSummary;
    }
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
const EMPTY_SNAPSHOT: ProjectIndexSnapshot = {
  files: [],
  tags: [],
  calendarEntries: [],
  graph: { nodes: [], edges: [] }
};

function describeError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.length > 0 ? error.message : fallback;
}

function describeReferenceSummary(references: number, files: number): string {
  if (references === 0) {
    return 'Nenhuma referência atualizada.';
  }
  const referenceLabel = references === 1 ? 'referência atualizada' : 'referências atualizadas';
  const fileLabel = files === 1 ? 'arquivo' : 'arquivos';
  const formattedReferences = formatNumber(references, i18n.locale);
  const formattedFiles = formatNumber(files, i18n.locale);
  return `${formattedReferences} ${referenceLabel} em ${formattedFiles} ${fileLabel}.`;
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
 * Sessão do projeto ativo: índice em memória, seleção, filtro de tag,
 * rascunho da nota e salvamento optimista com debounce.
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
  statusNotice = $state<StatusNotice | null>(null);
  calendar = $state<CalendarFile>(createEmptyCalendarFile());
  calendarError = $state<string | null>(null);
  activeView = $state<WorkspaceView>('file');
  returnToCalendar = $state<{ dateKey: string } | null>(null);
  /** Card que o Kanban deve abrir assim que o board selecionado montar. */
  pendingCardId = $state<string | null>(null);

  private indexer = new ProjectIndex();
  private sources = new Map<string, IndexSourceFile>();
  private slug: string | null = null;
  private pendingWrites = new Map<string, PendingWrite>();
  private calendarRaw: string | null = serializeCalendarFile(createEmptyCalendarFile());
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<boolean> | null = null;
  private activationToken = 0;
  private noticeSequence = 0;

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
      throw new Error('Aguarde a operação de arquivo terminar.');
    }
    const flushed = await this.flushPendingSave();
    if (!flushed) {
      throw new Error(this.saveError ?? 'Existe um arquivo por salvar. Tente novamente.');
    }

    const token = ++this.activationToken;
    this.slug = slug;
    this.resetSession();
    this.status = 'loading';

    try {
      const [sources, projectCalendar] = await Promise.all([
        loadProjectSources(this.storage, slug),
        loadProjectCalendar(this.storage, slug)
      ]);
      if (token !== this.activationToken) {
        return;
      }
      this.installSources(sources);
      this.installCalendar(projectCalendar);
      this.status = 'ready';
    } catch (error) {
      if (token !== this.activationToken) {
        return;
      }
      this.status = 'error';
      this.error = describeError(error, 'Não foi possível carregar os arquivos do projeto.');
    }
  }

  async deactivate(): Promise<void> {
    if (this.fileOperationBusy !== null) {
      throw new Error('Aguarde a operação de arquivo terminar.');
    }
    const flushed = await this.flushPendingSave();
    if (!flushed) {
      throw new Error(this.saveError ?? 'Existe um arquivo por salvar. Tente novamente.');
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
      const [sources, projectCalendar] = await Promise.all([
        loadProjectSources(this.storage, slug),
        loadProjectCalendar(this.storage, slug)
      ]);
      if (token !== this.activationToken || this.slug !== slug) {
        return;
      }
      this.installSources(sources);
      this.installCalendar(projectCalendar);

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
      this.error = describeError(error, 'Não foi possível atualizar os arquivos do projeto.');
    }
  }

  async selectFile(
    path: string,
    options: { returnToCalendarDate?: string } = {}
  ): Promise<boolean> {
    if (
      this.status !== 'ready' ||
      this.noteActionBusy !== null ||
      this.fileOperationBusy !== null
    ) {
      return false;
    }
    if (path === this.selectedPath) {
      this.activeView = 'file';
      this.applyReturnToCalendar(options.returnToCalendarDate);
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
    this.pendingCardId = null;
    this.activeView = 'file';
    this.applyReturnToCalendar(options.returnToCalendarDate);
    this.draftContent = target.kind === 'note' ? (this.sources.get(path)?.content ?? '') : '';
    this.saveStatus = 'idle';
    this.saveError = null;
    return true;
  }

  /** Conteúdo mais recente em memória, incluindo edições ainda no debounce. */
  getSourceContent(path: string): string | null {
    return this.sources.get(path)?.content ?? null;
  }

  /** Pede ao Kanban selecionado que abra o editor deste card ao montar. */
  requestCardOpen(cardId: string): void {
    this.pendingCardId = cardId;
  }

  clearPendingCard(): void {
    this.pendingCardId = null;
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
   * Salva uma imagem em `anexos/`, cria o bloco `image` no board ativo e
   * atualiza o índice de forma otimista. A escrita do anexo acontece antes
   * da atualização do board para nunca referenciar um arquivo inexistente.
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
          message: this.saveError ?? 'Não foi possível salvar o canvas antes de adicionar a imagem.'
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
          message: 'Use uma imagem PNG, JPEG, WEBP ou GIF com um nome de arquivo válido.'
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
        message: describeError(error, 'Não foi possível salvar a imagem em anexos/.')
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
    this.queuePendingWrite(slug, path, content);
  }

  private queuePendingWrite(slug: string, path: string, content: string): void {
    this.pendingWrites.set(path, { slug, path, content });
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

  /** Salva imediatamente qualquer edição pendente. Devolve false se o salvamento falhar. */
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
      if (this.pendingWrites.size > 0) {
        return this.flushPendingSave();
      }
      return true;
    }

    if (this.pendingWrites.size === 0) {
      return true;
    }

    const jobs = [...this.pendingWrites.values()];
    this.pendingWrites.clear();
    const jobSlug = jobs[0]?.slug ?? null;
    this.saveStatus = 'saving';

    const run = (async (): Promise<boolean> => {
      let failure: unknown = null;
      for (const job of jobs) {
        try {
          await this.storage.writeText(projectFilePath(job.slug, job.path), job.content);
        } catch (error) {
          if (failure === null) {
            failure = error;
          }
          // Uma edição mais recente do mesmo arquivo prevalece sobre a que falhou.
          if (!this.pendingWrites.has(job.path)) {
            this.pendingWrites.set(job.path, job);
          }
        }
      }

      if (this.slug === jobSlug) {
        if (failure !== null) {
          this.saveStatus = 'error';
          this.saveError = describeError(failure, 'Não foi possível salvar o arquivo.');
        } else if (this.pendingWrites.size === 0) {
          this.saveStatus = 'saved';
          this.saveError = null;
        } else {
          this.saveStatus = 'saving';
        }
      }
      return failure === null;
    })();

    this.inFlight = run;
    try {
      return await run;
    } finally {
      if (this.inFlight === run) {
        this.inFlight = null;
      }
    }
  }

  async createFile(kind: ProjectFileKind, rawBaseName: string): Promise<FileActionResult> {
    const slug = this.slug;
    if (
      slug === null ||
      this.status !== 'ready' ||
      this.creatingKind !== null ||
      this.noteActionBusy !== null ||
      this.fileOperationBusy !== null
    ) {
      return { ok: false, message: 'Já existe uma operação em andamento.' };
    }

    this.actionError = null;
    const catalog = i18n.catalog;
    const artifactResult = buildNamedArtifact(
      kind,
      rawBaseName,
      this.snapshot.files.map((file) => file.path),
      i18n.locale
    );
    if (!artifactResult.ok) {
      return {
        ok: false,
        message:
          artifactResult.reason === 'invalid'
            ? catalog.fileTree.nameInvalid
            : catalog.fileTree.nameDuplicate(artifactResult.fileName)
      };
    }

    this.creatingKind = kind;
    const token = this.activationToken;

    try {
      const flushed = await this.flushPendingSave();
      if (!flushed) {
        return {
          ok: false,
          message: this.saveError ?? 'Não foi possível salvar o arquivo atual antes de criar outro.'
        };
      }
      if (token !== this.activationToken || this.slug !== slug) {
        return { ok: false, message: 'O projeto mudou durante a operação.' };
      }

      const artifact = artifactResult.artifact;
      await this.storage.writeText(projectFilePath(slug, artifact.path), artifact.content);

      if (token !== this.activationToken || this.slug !== slug) {
        return { ok: false, message: 'O projeto mudou durante a operação.' };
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
      this.activeView = 'file';
      this.returnToCalendar = null;
      this.draftContent = kind === 'note' ? artifact.content : '';
      this.saveStatus = 'idle';
      this.saveError = null;
      return {
        ok: true,
        path: source.path,
        message: `Arquivo “${source.path}” criado.`
      };
    } catch (error) {
      return { ok: false, message: describeError(error, 'Não foi possível criar o arquivo.') };
    } finally {
      if (this.creatingKind === kind) {
        this.creatingKind = null;
      }
    }
  }

  /**
   * Renomeia um arquivo na mesma pasta, preservando a extensão do tipo e o conteúdo.
   * Salva edições pendentes antes e só altera o índice após sucesso no disco.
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
          message: this.saveError ?? 'Não foi possível salvar o arquivo antes de renomear.'
        };
      }
      if (token !== this.activationToken || this.slug !== slug) {
        return { ok: false, message: 'O projeto mudou durante a operação.' };
      }

      const source = this.sources.get(path);
      if (!source) {
        return { ok: false, message: 'O arquivo não está disponível no índice do projeto.' };
      }

      const plan = planRenameReferences({
        oldPath: path,
        newPath,
        sources: [...this.sources.values()],
        calendarRaw: this.calendarRaw
      });
      if (plan === null) {
        return {
          ok: false,
          message: 'Não foi possível planejar a atualização das referências deste arquivo.'
        };
      }

      const oldDiskPath = projectFilePath(slug, path);
      const newDiskPath = projectFilePath(slug, newPath);

      try {
        await this.storage.renameFile(oldDiskPath, newName);
      } catch (error) {
        return { ok: false, message: describeError(error, 'Não foi possível renomear o arquivo.') };
      }

      let targetContent = source.content;
      let targetWriteFailed = false;

      if (plan.target.changed) {
        try {
          await this.storage.writeText(newDiskPath, plan.target.content);
          targetContent = plan.target.content;
        } catch (error) {
          try {
            await this.storage.renameFile(newDiskPath, fileName);
            return {
              ok: false,
              message: describeError(
                error,
                'Não foi possível atualizar o conteúdo do arquivo; o rename foi desfeito.'
              )
            };
          } catch {
            // Sem rollback possível, o índice acompanha o arquivo já renomeado no disco.
            targetWriteFailed = true;
          }
        }
      }

      if (token !== this.activationToken || this.slug !== slug) {
        return { ok: false, message: 'O projeto mudou durante a operação.' };
      }

      const now = new Date().toISOString();
      const moved: IndexSourceFile = {
        path: newPath,
        kind: source.kind,
        content: targetContent,
        ...(targetContent !== source.content
          ? { modifiedAt: now }
          : source.modifiedAt !== undefined
            ? { modifiedAt: source.modifiedAt }
            : {})
      };
      const updatedSources = new Map<string, IndexSourceFile>();
      let referencesUpdated = 0;
      let filesUpdated = 0;
      let failedFiles = 0;
      let calendarRawToInstall: string | null = null;

      if (!targetWriteFailed) {
        if (plan.target.changed && plan.target.referenceEdits > 0) {
          referencesUpdated += plan.target.referenceEdits;
          filesUpdated += 1;
        }

        for (const change of plan.files) {
          try {
            await this.storage.writeText(
              projectFilePath(slug, change.path),
              change.content
            );
            const updated: IndexSourceFile = {
              path: change.path,
              kind: change.kind,
              content: change.content,
              modifiedAt: now
            };
            updatedSources.set(change.path, updated);
            referencesUpdated += change.referenceEdits;
            filesUpdated += 1;
          } catch {
            failedFiles += 1;
          }
        }

        const calendarChange = plan.calendar;
        if (calendarChange !== null) {
          try {
            await this.storage.writeText(
              projectFilePath(slug, CALENDAR_FILE),
              calendarChange.raw
            );
            calendarRawToInstall = calendarChange.raw;
            referencesUpdated += calendarChange.referenceEdits;
            filesUpdated += 1;
          } catch {
            failedFiles += 1;
          }
        }
      }

      if (token !== this.activationToken || this.slug !== slug) {
        return { ok: false, message: 'O projeto mudou durante a operação.' };
      }

      this.sources.delete(path);
      this.sources.set(newPath, moved);
      for (const [updatedPath, updated] of updatedSources) {
        this.sources.set(updatedPath, updated);
      }
      if (calendarRawToInstall !== null) {
        this.installPersistedCalendarRaw(calendarRawToInstall);
      }
      this.snapshot = this.indexer.applyChanges({
        remove: [path],
        upsert: [moved, ...updatedSources.values()]
      });
      this.dropStaleTagFilter();

      if (this.selectedPath === path) {
        this.selectedPath = newPath;
        if (moved.kind === 'note') {
          this.draftContent = moved.content;
        }
      } else if (this.selectedPath !== null) {
        const selectedUpdated = updatedSources.get(this.selectedPath);
        if (selectedUpdated?.kind === 'note') {
          this.draftContent = selectedUpdated.content;
        }
      }

      const baseMessage = `Arquivo renomeado para “${newName}”.`;
      let message: string;
      let tone: StatusNotice['tone'] = 'info';

      if (targetWriteFailed) {
        tone = 'warning';
        message =
          `${baseMessage} Não foi possível atualizar o conteúdo interno; ` +
          'as referências não foram alteradas.';
      } else {
        const referenceSummary = describeReferenceSummary(referencesUpdated, filesUpdated);
        if (failedFiles > 0) {
          tone = 'warning';
          const failureLabel =
            failedFiles === 1
              ? '1 arquivo não pôde ser atualizado.'
              : `${formatNumber(failedFiles, i18n.locale)} arquivos não puderam ser atualizados.`;
          message = `${baseMessage} ${referenceSummary} ${failureLabel}`;
        } else {
          message = `${baseMessage} ${referenceSummary}`;
        }
      }

      this.showStatusNotice(message, tone);
      return {
        ok: true,
        path: newPath,
        message,
        renameSummary: { referencesUpdated, filesUpdated, failedFiles }
      };
    } finally {
      if (this.fileOperationBusy === 'rename') {
        this.fileOperationBusy = null;
      }
    }
  }

  /**
   * Exclui um arquivo do disco e do índice. Se for o arquivo aberto, limpa a seleção
   * e o rascunho sem salvar alterações posteriores à exclusão.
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
          message: this.saveError ?? 'Não foi possível salvar o arquivo antes de excluir.'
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
        this.pendingWrites.delete(path);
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
      return this.failNoteAction('Aguarde a operação de arquivo terminar.');
    }

    const resolution = buildLinkResolver(toFileDescriptors(this.snapshot.files))(cleanTarget);

    if (resolution.status === 'ambiguous') {
      return this.failNoteAction(
        `Wikilink ambíguo: “${cleanTarget}” corresponde a ${formatNumber(resolution.candidates.length, i18n.locale)} arquivos. Use um caminho mais específico.`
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
      // A nota atual pode ter edições ainda no debounce; salva-as antes de criar/abrir outra.
      if (!(await this.flushPendingSave())) {
        return this.failNoteAction(
          this.saveError ?? 'Não foi possível salvar a nota atual antes de criar o destino.'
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
          `Wikilink ambíguo: “${cleanTarget}” corresponde a ${formatNumber(latestResolution.candidates.length, i18n.locale)} arquivos. Use um caminho mais específico.`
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

      // Alvos com caminho podem continuar sem resolução direta; se o título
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
      this.activeView = 'file';
      this.draftContent = plan.content;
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
   * Extrai a seleção atual para uma nova nota. A nota de origem é salva com o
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
        return this.failNoteAction(this.saveError ?? 'Não foi possível salvar a nota antes de extrair.');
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
            // A falha original é mais relevante; o arquivo poderá ser removido manualmente.
          }
          throw error;
        }
      } catch (error) {
        return this.failNoteAction(
          describeError(error, 'Não foi possível salvar a nota extraída e a nota de origem.')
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
      this.activeView = 'file';
      this.draftContent = plan.content;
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

  /** Adiciona a seleção como Card no primeiro Kanban válido, sem abrir o módulo Kanban. */
  async sendSelectionToKanban(range: SelectionRange): Promise<NoteActionResult> {
    const slug = this.slug;
    const path = this.selectedPath;
    const file = this.selectedFile;
    const token = this.activationToken;

    if (this.status !== 'ready' || slug === null || path === null || file?.kind !== 'note') {
      return this.failNoteAction('Não há uma nota ativa de onde enviar o Card.');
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
      return this.failNoteAction('Selecione um texto para enviar ao Kanban.');
    }

    this.noteActionBusy = 'kanban';
    this.actionError = null;

    try {
      if (!(await this.flushPendingSave())) {
        return this.failNoteAction(this.saveError ?? 'Não foi possível salvar a nota antes de enviar.');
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
          message: 'O projeto mudou durante o envio. Verifique o Kanban do projeto anterior.'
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
        describeError(error, 'Não foi possível enviar a seleção para o Kanban.')
      );
    } finally {
      if (token === this.activationToken && this.noteActionBusy === 'kanban') {
        this.noteActionBusy = null;
      }
    }
  }

  openCalendar(): void {
    if (this.status === 'ready') {
      this.activeView = 'calendar';
    }
  }

  closeCalendar(): void {
    if (this.activeView === 'calendar') {
      this.activeView = 'file';
    }
  }

  /** Guarda a data do calendário para onde o usuário pode querer voltar. */
  rememberCalendarDate(dateKey: string): void {
    if (isCalendarDateKey(dateKey)) {
      this.returnToCalendar = { dateKey };
    }
  }

  clearReturnToCalendar(): void {
    this.returnToCalendar = null;
  }

  /**
   * Abre um arquivo a partir do calendário e mantém o contexto de retorno.
   * A seleção manual normal continua a limpar `returnToCalendar`.
   */
  async selectFileFromCalendar(path: string, dateKey: string): Promise<boolean> {
    return this.selectFile(path, { returnToCalendarDate: dateKey });
  }

  private applyReturnToCalendar(dateKey: string | undefined): void {
    if (dateKey !== undefined && isCalendarDateKey(dateKey)) {
      this.returnToCalendar = { dateKey };
    } else {
      this.returnToCalendar = null;
    }
  }

  toggleCalendar(): void {
    if (this.status !== 'ready') {
      return;
    }
    this.activeView = this.activeView === 'calendar' ? 'file' : 'calendar';
  }

  /** Abre o grafo sem alterar o arquivo selecionado nem o rascunho atual. */
  openGraph(): void {
    if (this.status === 'ready') {
      this.activeView = 'graph';
    }
  }

  closeGraph(): void {
    if (this.activeView === 'graph') {
      this.activeView = 'file';
    }
  }

  toggleGraph(): void {
    if (this.status !== 'ready') {
      return;
    }
    this.activeView = this.activeView === 'graph' ? 'file' : 'graph';
  }

  /** Cria (ou abre, se já existir) a nota diária `notas/YYYY-MM-DD.md`. */
  async createDailyNote(dateKey: string): Promise<CalendarActionResult> {
    const path = calendarDailyNotePath(dateKey);
    if (path === null) {
      return this.failCalendarAction('Data inválida para a nota diária.');
    }
    const slug = this.slug;
    if (slug === null || this.status !== 'ready') {
      return this.failCalendarAction('O projeto ainda não está pronto para criar a nota diária.');
    }
    if (this.creatingKind !== null || this.noteActionBusy !== null || this.fileOperationBusy !== null) {
      return this.failCalendarAction('Já existe uma operação em andamento.');
    }

    const existing = this.snapshot.files.find(
      (file) => file.kind === 'note' && calendarDateFromDailyNotePath(file.path) === dateKey
    );
    if (existing !== undefined) {
      const opened = await this.selectFileFromCalendar(existing.path, dateKey);
      return opened
        ? {
            ok: true,
            path: existing.path,
            alreadyExisted: true,
            message: 'A nota diária já existia e foi aberta.'
          }
        : this.failCalendarAction(this.saveError ?? 'Não foi possível abrir a nota diária.');
    }

    const token = this.activationToken;
    this.creatingKind = 'note';
    this.actionError = null;
    try {
      if (!(await this.flushPendingSave())) {
        return this.failCalendarAction(
          this.saveError ?? 'Não foi possível salvar o arquivo atual antes de criar a nota diária.'
        );
      }
      if (token !== this.activationToken || this.slug !== slug) {
        return this.failCalendarAction('O projeto mudou durante a criação da nota diária.');
      }

      const formattedDate = formatDate(dateKey, i18n.locale, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      });
      const content = `# Nota diária — ${formattedDate}\n\n`;
      await this.storage.writeText(projectFilePath(slug, path), content);

      if (token !== this.activationToken || this.slug !== slug) {
        return this.failCalendarAction('O projeto mudou durante a criação da nota diária.');
      }

      const source: IndexSourceFile = {
        path,
        kind: 'note',
        content,
        modifiedAt: new Date().toISOString()
      };
      this.sources.set(path, source);
      this.snapshot = this.indexer.upsertFile(source);
      this.dropStaleTagFilter();
      this.selectedPath = path;
      this.activeView = 'file';
      this.returnToCalendar = { dateKey };
      this.draftContent = content;
      this.saveStatus = 'saved';
      this.saveError = null;
      return { ok: true, path, message: 'Nota diária criada e aberta.' };
    } catch (error) {
      return this.failCalendarAction(
        describeError(error, 'Não foi possível criar a nota diária.')
      );
    } finally {
      if (this.creatingKind === 'note') {
        this.creatingKind = null;
      }
    }
  }

  /** Cria um card num kanban existente com o `dueDate` preenchido, sem sair do calendário. */
  createCardOnDate(input: CalendarCardInput): CalendarActionResult {
    const slug = this.slug;
    if (slug === null || this.status !== 'ready') {
      return this.failCalendarAction('O projeto ainda não está pronto para criar o Card.');
    }
    if (this.creatingKind !== null || this.noteActionBusy !== null || this.fileOperationBusy !== null) {
      return this.failCalendarAction('Já existe uma operação em andamento.');
    }
    if (!isCalendarDateKey(input.dateKey)) {
      return this.failCalendarAction('Data inválida para o Card.');
    }
    if (input.title.trim().length === 0) {
      return this.failCalendarAction('Informe um título para o Card.');
    }

    const source = this.sources.get(input.kanbanPath);
    if (source?.kind !== 'kanban') {
      return this.failCalendarAction('O Kanban escolhido não está disponível.');
    }

    let cardId: string | null = null;
    const next = applyKanbanMutation(source.content, (kanban) => {
      const added = addCard(kanban, input.columnId, input.title);
      if (added === null) {
        return kanban;
      }
      cardId = added.cardId;
      return updateCard(added.kanban, added.cardId, { dueDate: input.dateKey });
    });
    if (next === null || cardId === null) {
      return this.failCalendarAction(
        'Não foi possível criar o Card; verifique o Kanban e a coluna escolhidos.'
      );
    }

    this.stageContentEdit(slug, input.kanbanPath, 'kanban', next, new Date().toISOString());
    return {
      ok: true,
      path: input.kanbanPath,
      cardId,
      message: 'Card criado com a data escolhida.'
    };
  }

  addCalendarEvent(input: CalendarEventInput): CalendarActionResult {
    const blocked = this.calendarWriteBlockReason();
    if (blocked !== null) {
      return this.failCalendarAction(blocked);
    }
    const raw = this.calendarRaw;
    const slug = this.slug;
    if (raw === null || slug === null) {
      return this.failCalendarAction('O calendário não está disponível.');
    }

    let eventId: string | null = null;
    let invalid = false;
    const next = applyCalendarMutation(raw, (calendar) => {
      const added = createCalendarEvent(calendar, input);
      if (added === null) {
        invalid = true;
        return calendar;
      }
      eventId = added.event.id;
      return added.calendar;
    });
    if (next === null) {
      return this.failCalendarAction('Não foi possível atualizar calendar.json com segurança.');
    }
    if (invalid || eventId === null) {
      return this.failCalendarAction('Informe um título e uma data válidos para o evento.');
    }
    if (!this.commitCalendarRaw(slug, next)) {
      return this.failCalendarAction('Não foi possível atualizar calendar.json com segurança.');
    }
    return { ok: true, id: eventId, message: 'Evento criado.' };
  }

  updateCalendarEvent(eventId: string, patch: CalendarEventPatch): CalendarActionResult {
    const blocked = this.calendarWriteBlockReason();
    if (blocked !== null) {
      return this.failCalendarAction(blocked);
    }
    const raw = this.calendarRaw;
    const slug = this.slug;
    if (raw === null || slug === null) {
      return this.failCalendarAction('O calendário não está disponível.');
    }
    if (!this.calendar.events.some((event) => event.id === eventId)) {
      return this.failCalendarAction('O evento já não existe.');
    }

    let changed = false;
    const next = applyCalendarMutation(raw, (calendar) => {
      const updated = patchCalendarEvent(calendar, eventId, patch);
      if (updated === calendar) {
        return calendar;
      }
      changed = true;
      return updated;
    });
    if (next === null) {
      return this.failCalendarAction('Não foi possível atualizar calendar.json com segurança.');
    }
    if (!changed) {
      return this.failCalendarAction('Os dados do evento são inválidos.');
    }
    if (!this.commitCalendarRaw(slug, next)) {
      return this.failCalendarAction('Não foi possível atualizar calendar.json com segurança.');
    }
    return { ok: true, id: eventId, message: 'Evento atualizado.' };
  }

  deleteCalendarEvent(eventId: string): CalendarActionResult {
    const blocked = this.calendarWriteBlockReason();
    if (blocked !== null) {
      return this.failCalendarAction(blocked);
    }
    const raw = this.calendarRaw;
    const slug = this.slug;
    if (raw === null || slug === null) {
      return this.failCalendarAction('O calendário não está disponível.');
    }
    if (!this.calendar.events.some((event) => event.id === eventId)) {
      return this.failCalendarAction('O evento já não existe.');
    }

    const next = applyCalendarMutation(raw, (calendar) => removeCalendarEvent(calendar, eventId));
    if (next === null) {
      return this.failCalendarAction('Não foi possível atualizar calendar.json com segurança.');
    }
    if (!this.commitCalendarRaw(slug, next)) {
      return this.failCalendarAction('Não foi possível atualizar calendar.json com segurança.');
    }
    return { ok: true, id: eventId, message: 'Evento excluído.' };
  }

  /** Registra uma sessão de foco concluída no `calendar.json` do projeto ativo. */
  recordPomodoroCompletion(record: PomodoroSessionRecord): void {
    const slug = this.slug;
    if (slug === null || this.status !== 'ready' || this.calendarRaw === null) {
      return;
    }
    const completedDate = new Date(record.completedAt);
    if (Number.isNaN(completedDate.getTime())) {
      return;
    }
    const durationMinutes = Math.round(record.durationMinutes);
    if (!Number.isInteger(durationMinutes) || durationMinutes <= 0) {
      return;
    }

    let task: CalendarTaskSnapshot | null = null;
    if (record.task !== null && record.task.projectSlug === slug) {
      task =
        record.task.kind === 'note'
          ? { kind: 'note', path: record.task.path, label: record.task.label }
          : {
              kind: 'kanban-card',
              path: record.task.path,
              cardId: record.task.cardId,
              label: record.task.label
            };
    }

    const raw = this.calendarRaw;
    const next = applyCalendarMutation(raw, (calendar) => {
      const added = addPomodoroSession(calendar, {
        date: calendarDateKey(completedDate),
        completedAt: completedDate.toISOString(),
        durationMinutes,
        task
      });
      return added?.calendar ?? calendar;
    });
    if (next === null) {
      return;
    }
    this.commitCalendarRaw(slug, next);
  }

  private failCalendarAction(message: string): CalendarActionResult {
    return { ok: false, message };
  }

  private calendarWriteBlockReason(): string | null {
    if (this.slug === null || this.status !== 'ready') {
      return 'O projeto ainda não está pronto para alterar o calendário.';
    }
    if (this.fileOperationBusy !== null) {
      return 'Aguarde a operação de arquivo terminar.';
    }
    if (this.calendarRaw === null) {
      return this.calendarError ?? 'calendar.json está inválido e não será sobrescrito.';
    }
    return null;
  }

  private commitCalendarRaw(slug: string, raw: string): boolean {
    if (!this.installPersistedCalendarRaw(raw)) {
      return false;
    }
    this.queuePendingWrite(slug, CALENDAR_FILE, raw);
    return true;
  }

  private installPersistedCalendarRaw(raw: string): boolean {
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      return false;
    }
    const calendar = parseCalendarFile(value);
    if (calendar === null) {
      return false;
    }
    this.calendar = calendar;
    this.calendarRaw = raw;
    this.calendarError = null;
    return true;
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

  dismissStatusNotice(): void {
    this.statusNotice = null;
  }

  private showStatusNotice(message: string, tone: StatusNotice['tone']): void {
    this.noticeSequence += 1;
    this.statusNotice = { id: this.noticeSequence, tone, message };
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

  private installCalendar(loaded: LoadedProjectCalendar): void {
    this.calendar = loaded.calendar;
    this.calendarError = loaded.issue;
    this.calendarRaw =
      loaded.raw ??
      (loaded.issue === null ? serializeCalendarFile(createEmptyCalendarFile()) : null);
  }

  private resetSession(): void {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.pendingWrites.clear();
    this.sources = new Map();
    this.indexer = new ProjectIndex();
    this.snapshot = EMPTY_SNAPSHOT;
    this.calendar = createEmptyCalendarFile();
    this.calendarRaw = serializeCalendarFile(createEmptyCalendarFile());
    this.calendarError = null;
    this.activeView = 'file';
    this.returnToCalendar = null;
    this.pendingCardId = null;
    this.selectedPath = null;
    this.tagFilter = null;
    this.draftContent = '';
    this.saveStatus = 'idle';
    this.saveError = null;
    this.creatingKind = null;
    this.actionError = null;
    this.statusNotice = null;
    this.noteActionBusy = null;
    this.fileOperationBusy = null;
    this.error = null;
  }
}
