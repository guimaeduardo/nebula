import {
  DEFAULT_LOCALE,
  DEFAULT_POMODORO_PREFERENCES,
  DEFAULT_THEME,
  cleanProjectName,
  isLocaleId,
  isThemeId,
  normalizePomodoroPreferences,
  normalizeProjectColor,
  normalizeProjectIcon,
  type BackupImportMode,
  type BackupImportSummary,
  type LocaleId,
  type PomodoroPreferences,
  type ThemeId,
  type WorkspaceSettings
} from '@nebula/shared';
import { setLocale } from '#lib/i18n/i18n.svelte.ts';
import { applyTheme, readCachedTheme, themeState } from '#lib/themes/theme.svelte.ts';
import { StorageError, type BackupDownload, type StorageAdapter } from '#lib/storage/index.ts';
import {
  loadWorkspaceSearchIndex,
  type WorkspaceSearchIndex,
  type WorkspaceSearchResult
} from '#lib/search/workspaceSearch.ts';
import { PomodoroController } from '../../modules/pomodoro/pomodoro.svelte.ts';
import { ProjectSession } from './projectSession.svelte.ts';
import { canDeleteProject, chooseNextProject } from './projectDeletion.ts';
import type { CreateProjectInput } from './templates.ts';
import {
  createProjectOnDisk,
  listProjects,
  loadWorkspaceSettings,
  saveProjectManifest,
  writeWorkspaceSettings,
  type Project
} from './workspaceRepository.ts';

export type WorkspacePhase = 'loading' | 'onboarding' | 'picker' | 'ready' | 'unavailable';

export interface ProjectUpdateInput {
  name: string;
  icon: string | null;
  color: string | null;
  theme: ThemeId | null;
}

export type DeleteProjectFailure = 'last' | 'busy' | 'save' | 'missing' | 'failed';

export type DeleteProjectResult =
  | { ok: true; nextSlug: string | null }
  | { ok: false; reason: DeleteProjectFailure };

interface ProjectWriteQueue {
  pending: Project | null;
  running: Promise<void> | null;
  failed: boolean;
}

function describeError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.length > 0 ? error.message : fallback;
}

function sortProjects(
  projects: Project[],
  locale: LocaleId = DEFAULT_LOCALE
): Project[] {
  return [...projects].sort((a, b) =>
    a.manifest.name.localeCompare(b.manifest.name, locale, { sensitivity: 'base' })
  );
}

/**
 * Estado global do workspace: arranque, projetos, configurações e tema.
 * Toda a persistência passa pelo StorageAdapter injectado.
 */
export class WorkspaceController {
  phase = $state<WorkspacePhase>('loading');
  settings = $state<WorkspaceSettings>({
    version: 1,
    theme: DEFAULT_THEME,
    activeProject: null,
    locale: DEFAULT_LOCALE,
    pomodoro: { ...DEFAULT_POMODORO_PREFERENCES },
    pomodoroCollapsed: false
  });
  projects = $state<Project[]>([]);
  activeProject = $state<Project | null>(null);
  workspaceLabel = $state<string | null>(null);
  warnings = $state<string[]>([]);
  operationError = $state<string | null>(null);
  settingsError = $state<string | null>(null);
  projectWriteError = $state<string | null>(null);
  busy = $state(false);

  readonly session: ProjectSession;
  readonly pomodoro: PomodoroController;

  private settingsDirty = false;
  private settingsWriting: Promise<void> | null = null;
  private settingsFlushFailed = false;
  private readonly projectWrites = new Map<string, ProjectWriteQueue>();
  private readonly deletingProjects = new Set<string>();

  constructor(private readonly storage: StorageAdapter) {
    this.session = new ProjectSession(storage);
    this.pomodoro = new PomodoroController({
      preferences: this.settings.pomodoro,
      persistPreferences: (preferences) => {
        this.updatePomodoroPreferences(preferences);
      },
      onFocusCompleted: (completion) => {
        this.session.recordPomodoroCompletion(completion);
      }
    });
  }

  get notice(): string | null {
    return this.operationError ?? this.settingsError ?? this.projectWriteError;
  }

  async boot(): Promise<void> {
    this.phase = 'loading';
    this.operationError = null;

    try {
      const fallbackTheme = readCachedTheme() ?? themeState.current ?? DEFAULT_THEME;
      const loaded = await loadWorkspaceSettings(this.storage, fallbackTheme);
      const [listed, info] = await Promise.all([
        listProjects(this.storage, loaded.settings.locale),
        this.storage.getWorkspaceInfo()
      ]);

      this.settings = loaded.settings;
      setLocale(loaded.settings.locale);
      this.pomodoro.syncPreferences(loaded.settings.pomodoro);
      this.projects = listed.projects;
      this.workspaceLabel = info.workspaceLabel;
      this.warnings = [...loaded.issues, ...listed.warnings];

      if (this.projects.length === 0) {
        this.activeProject = null;
        this.configuredTheme();
        this.phase = 'onboarding';
        return;
      }

      const target = this.settings.activeProject
        ? this.projects.find((project) => project.slug === this.settings.activeProject)
        : undefined;

      if (target === undefined) {
        this.activeProject = null;
        this.configuredTheme();
        this.phase = 'picker';
        return;
      }

      await this.openProject(target);
    } catch (error) {
      this.phase = 'unavailable';
      this.operationError = describeError(
        error,
        'Não foi possível ligar ao servidor local do Nebula.'
      );
    }
  }

  async selectProject(slug: string): Promise<boolean> {
    if (this.busy) {
      return false;
    }
    const target = this.projects.find((project) => project.slug === slug);
    if (!target) {
      return false;
    }

    this.busy = true;
    this.operationError = null;
    try {
      return await this.openProject(target);
    } finally {
      this.busy = false;
    }
  }

  async createProject(
    input: CreateProjectInput,
    options: { globalTheme?: ThemeId } = {}
  ): Promise<boolean> {
    if (this.busy) {
      return false;
    }

    this.busy = true;
    this.operationError = null;

    try {
      if (this.activeProject !== null) {
        const flushed = await this.session.flushPendingSave();
        if (!flushed) {
          this.operationError =
            this.session.saveError ?? 'Existe uma nota por salvar. Tente novamente.';
          return false;
        }
      }

      const project = await createProjectOnDisk(
        this.storage,
        input,
        this.projects.map((item) => item.slug),
        this.settings.locale
      );

      if (options.globalTheme !== undefined && isThemeId(options.globalTheme)) {
        this.settings = { ...this.settings, theme: options.globalTheme };
      }

      this.projects = sortProjects([...this.projects, project], this.settings.locale);
      return await this.openProject(project);
    } catch (error) {
      this.operationError = describeError(error, 'Não foi possível criar o setor.');
      return false;
    } finally {
      this.busy = false;
    }
  }

  /**
   * Exclui um setor do disco. Para o setor ativo, salva e encerra a sessão
   * antes de apagar a pasta e abre o setor vizinho na lista ordenada.
   */
  async deleteProject(slug: string): Promise<DeleteProjectResult> {
    if (this.busy) {
      return { ok: false, reason: 'busy' };
    }
    const target = this.projects.find((project) => project.slug === slug);
    if (!target) {
      return { ok: false, reason: 'missing' };
    }
    if (!canDeleteProject(this.projects, slug)) {
      return { ok: false, reason: 'last' };
    }

    const wasActive = this.activeProject?.slug === slug;
    let deactivated = false;
    let deleted = false;
    this.busy = true;
    this.deletingProjects.add(slug);

    try {
      if (wasActive) {
        if (
          this.session.creatingKind !== null ||
          this.session.noteActionBusy !== null ||
          this.session.fileOperationBusy !== null
        ) {
          return { ok: false, reason: 'busy' };
        }
        const flushed = await this.session.flushPendingSave();
        if (!flushed) {
          return { ok: false, reason: 'save' };
        }
        try {
          await this.session.deactivate();
        } catch {
          return { ok: false, reason: 'save' };
        }
        deactivated = true;
      }

      await this.discardProjectWrites(slug);
      await this.storage.deleteProject(slug);
      deleted = true;
      this.deletingProjects.delete(slug);

      const next = wasActive ? chooseNextProject(this.projects, slug) : null;
      this.projects = this.projects.filter((project) => project.slug !== slug);

      if (wasActive) {
        if (next !== null) {
          const opened = await this.openProject(next);
          if (!opened) {
            this.activeProject = null;
            this.settings = { ...this.settings, activeProject: null };
            this.configuredTheme();
            this.phase = this.projects.length > 0 ? 'picker' : 'onboarding';
            this.enqueueSettingsWrite();
            return { ok: true, nextSlug: null };
          }
          return { ok: true, nextSlug: next.slug };
        }

        this.activeProject = null;
        this.settings = { ...this.settings, activeProject: null };
        this.configuredTheme();
        this.phase = this.projects.length > 0 ? 'picker' : 'onboarding';
        this.enqueueSettingsWrite();
        return { ok: true, nextSlug: null };
      }

      return { ok: true, nextSlug: null };
    } catch (error) {
      if (deleted) {
        this.activeProject = null;
        this.settings = { ...this.settings, activeProject: null };
        this.configuredTheme();
        this.phase = this.projects.length > 0 ? 'picker' : 'onboarding';
        this.enqueueSettingsWrite();
        return { ok: true, nextSlug: null };
      }
      if (deactivated && wasActive) {
        try {
          await this.openProject(target);
        } catch {
          this.operationError = 'Não foi possível reabrir o setor após a falha.';
        }
      }
      if (error instanceof StorageError && error.code === 'conflict') {
        return { ok: false, reason: 'last' };
      }
      if (error instanceof StorageError && error.code === 'not_found') {
        return { ok: false, reason: 'missing' };
      }
      return { ok: false, reason: 'failed' };
    } finally {
      if (!deleted) {
        this.deletingProjects.delete(slug);
      }
      this.busy = false;
    }
  }

  updateProject(slug: string, update: ProjectUpdateInput): boolean {
    const current = this.projects.find((project) => project.slug === slug);
    if (!current) {
      return false;
    }

    const name = cleanProjectName(update.name);
    if (name === null) {
      this.operationError = 'Informe um nome de setor com até 80 caracteres.';
      return false;
    }

    const updated: Project = {
      slug: current.slug,
      manifest: {
        ...current.manifest,
        name,
        icon: normalizeProjectIcon(update.icon),
        color: normalizeProjectColor(update.color),
        theme: isThemeId(update.theme) ? update.theme : null
      }
    };

    this.projects = sortProjects(
      this.projects.map((project) => (project.slug === slug ? updated : project)),
      this.settings.locale
    );
    if (this.activeProject?.slug === slug) {
      this.activeProject = updated;
      this.configuredTheme();
    }
    this.queueProjectWrite(updated);
    return true;
  }

  /**
   * Seletor da barra superior: com override ativo altera o tema do projeto;
   * caso contrário altera o tema global.
   */
  changeTheme(theme: ThemeId): void {
    if (!isThemeId(theme)) {
      return;
    }

    const active = this.activeProject;
    if (active !== null && active.manifest.theme !== null) {
      const updated: Project = {
        slug: active.slug,
        manifest: { ...active.manifest, theme }
      };
      this.activeProject = updated;
      this.projects = this.projects.map((project) =>
        project.slug === updated.slug ? updated : project
      );
      this.configuredTheme();
      this.queueProjectWrite(updated);
      return;
    }

    this.settings = { ...this.settings, theme };
    this.configuredTheme();
    this.enqueueSettingsWrite();
  }

  /**
   * Aplica o locale imediatamente e persiste settings.json pelo mesmo fluxo
   * de salvamento do workspace. Em caso de falha, restaura o locale anterior.
   */
  async changeLocale(next: LocaleId): Promise<boolean> {
    if (!isLocaleId(next)) {
      return false;
    }
    const previous = this.settings.locale;
    if (next === previous) {
      return true;
    }

    this.settingsError = null;
    this.settings = { ...this.settings, locale: next };
    setLocale(next);

    await this.enqueueSettingsWrite();
    if (this.settingsError === null && this.settings.locale === next) {
      return true;
    }

    this.settings = { ...this.settings, locale: previous };
    setLocale(previous);
    this.settingsError = null;
    return false;
  }

  updatePomodoroPreferences(preferences: PomodoroPreferences): boolean {
    const normalized = normalizePomodoroPreferences(preferences);
    if (normalized === null) {
      return false;
    }
    const current = this.settings.pomodoro;
    if (
      current.focusMinutes === normalized.focusMinutes &&
      current.shortBreakMinutes === normalized.shortBreakMinutes &&
      current.longBreakMinutes === normalized.longBreakMinutes &&
      current.longBreakEvery === normalized.longBreakEvery
    ) {
      return true;
    }
    this.settings = { ...this.settings, pomodoro: normalized };
    this.enqueueSettingsWrite();
    return true;
  }

  /** Recolhe ou expande o widget do Pomodoro, persistindo em settings.json. */
  setPomodoroCollapsed(collapsed: boolean): void {
    if (this.settings.pomodoroCollapsed === collapsed) {
      return;
    }
    this.settings = { ...this.settings, pomodoroCollapsed: collapsed };
    this.enqueueSettingsWrite();
  }

  /** Carrega o corpus de busca global usando o StorageAdapter e o rascunho ativo. */
  buildSearchIndex(): Promise<WorkspaceSearchIndex> {
    const projects = this.projects.map((project) => ({
      slug: project.slug,
      name: project.manifest.name
    }));
    return loadWorkspaceSearchIndex(this.storage, projects, (slug, path) => {
      if (this.activeProject?.slug !== slug) {
        return null;
      }
      return this.session.getSourceContent(path);
    });
  }

  /** Abre uma nota ou o editor de um card encontrado pela busca global. */
  async openSearchResult(result: WorkspaceSearchResult): Promise<boolean> {
    if (this.busy) {
      return false;
    }
    if (this.activeProject?.slug !== result.projectSlug) {
      const openedProject = await this.selectProject(result.projectSlug);
      if (!openedProject) {
        return false;
      }
    }
    const openedFile = await this.session.selectFile(result.path);
    if (!openedFile) {
      return false;
    }
    if (result.kind === 'card' && result.cardId !== undefined) {
      this.session.requestCardOpen(result.cardId);
    }
    return true;
  }

  /**
   * Garante que edições pendentes foram persistidas antes de gerar o ZIP.
   */
  async exportBackup(): Promise<BackupDownload> {
    if (this.busy) {
      throw new Error('Aguarde a operação em andamento antes de exportar o backup.');
    }
    const saved = await this.session.flushPendingSave();
    if (!saved) {
      throw new Error(this.session.saveError ?? 'Existe uma nota por salvar. Tente novamente.');
    }
    await this.waitForBackgroundWrites();
    return this.storage.exportBackup();
  }

  /**
   * Executa uma operação externa de sync nativo com o workspace bloqueado.
   * Persiste escritas pendentes, fecha o projeto ativo para impedir que um
   * editor antigo grave por cima dos arquivos baixados e recarrega tudo do
   * disco ao final, inclusive quando o sync termina com erros parciais.
   */
  async runNativeSync<T>(operation: () => Promise<T>): Promise<T> {
    if (this.busy) {
      throw new Error('Aguarde a operação em andamento antes de sincronizar.');
    }
    this.busy = true;
    let deactivated = false;

    try {
      const saved = await this.session.flushPendingSave();
      if (!saved) {
        throw new Error(this.session.saveError ?? 'Existe uma nota por salvar. Tente novamente.');
      }
      await this.waitForBackgroundWrites();
      const projectFailed = [...this.projectWrites.values()].some((queue) => queue.failed);
      if (this.settingsFlushFailed || projectFailed) {
        throw new Error('Não foi possível salvar as alterações pendentes antes de sincronizar.');
      }

      if (this.activeProject !== null) {
        await this.session.deactivate();
        deactivated = true;
      }

      let result: T;
      try {
        result = await operation();
      } catch (error) {
        if (deactivated) {
          try {
            await this.boot();
          } catch {
            // O erro original do sync é mais relevante para o utilizador.
          }
        }
        throw error;
      }

      await this.boot();
      return result;
    } finally {
      this.busy = false;
    }
  }

  /**
   * Importa o backup e recarrega o workspace do disco. A sessão é desativada
   * antes da escrita para que nenhum editor antigo volte a gravar sobre o ZIP.
   */
  async importBackup(
    archive: ArrayBuffer,
    mode: BackupImportMode
  ): Promise<BackupImportSummary> {
    if (this.busy) {
      throw new Error('Aguarde a operação em andamento antes de importar o backup.');
    }
    this.busy = true;
    let needsReload = false;

    try {
      const saved = await this.session.flushPendingSave();
      if (!saved) {
        throw new Error(this.session.saveError ?? 'Existe uma nota por salvar. Tente novamente.');
      }
      await this.waitForBackgroundWrites();

      if (this.activeProject !== null) {
        await this.session.deactivate();
        needsReload = true;
      }

      const summary = await this.storage.importBackup(archive, mode);
      needsReload = true;
      await this.boot();
      needsReload = false;

      if (this.phase === 'unavailable') {
        throw new Error(
          this.operationError ?? 'Backup importado, mas não foi possível recarregar o workspace.'
        );
      }
      return summary;
    } catch (error) {
      if (needsReload) {
        try {
          await this.boot();
        } catch {
          // O erro original da importação é mais relevante para o utilizador.
        }
      }
      throw error;
    } finally {
      this.busy = false;
    }
  }

  dismissNotice(): void {
    this.operationError = null;
    this.settingsError = null;
    this.projectWriteError = null;
  }

  /**
   * Antes de fechar a janela desktop, persiste notas no debounce e aguarda
   * settings/project.json em voo. Retorna false se algum salvamento falhar.
   */
  async flushBeforeClose(): Promise<boolean> {
    const idle = await this.waitForBusyToFinish();
    if (!idle) {
      this.operationError = 'Aguarde a operação em andamento antes de fechar o Nebula.';
      return false;
    }

    const notesSaved = await this.session.flushPendingSave();
    if (!notesSaved) {
      return false;
    }

    await this.waitForBackgroundWrites();
    const projectFailed = [...this.projectWrites.values()].some((queue) => queue.failed);
    return !this.settingsFlushFailed && !projectFailed;
  }

  private async waitForBusyToFinish(timeoutMs = 10_000): Promise<boolean> {
    const startedAt = Date.now();
    while (this.busy) {
      if (Date.now() - startedAt >= timeoutMs) {
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    return true;
  }

  private async waitForBackgroundWrites(): Promise<void> {
    for (;;) {
      const waits: Promise<void>[] = [];
      if (this.settingsWriting !== null) {
        waits.push(this.settingsWriting);
      }
      for (const queue of this.projectWrites.values()) {
        if (queue.running !== null) {
          waits.push(queue.running);
        }
      }
      if (waits.length === 0) {
        return;
      }
      await Promise.all(waits);
    }
  }

  private async openProject(project: Project): Promise<boolean> {
    try {
      await this.session.deactivate();
    } catch (error) {
      this.operationError = describeError(error, 'Existe uma nota por salvar.');
      return false;
    }

    if (this.activeProject !== null && this.activeProject.slug !== project.slug) {
      this.pomodoro.clearTask();
    }
    this.activeProject = project;
    this.settings = { ...this.settings, activeProject: project.slug };
    this.configuredTheme();
    this.phase = 'ready';
    this.enqueueSettingsWrite();

    await this.session.activate(project.slug);
    return true;
  }

  private configuredTheme(): void {
    applyTheme(this.activeProject?.manifest.theme ?? this.settings.theme);
  }

  private enqueueSettingsWrite(): Promise<void> {
    this.settingsDirty = true;
    if (this.settingsWriting === null) {
      this.settingsWriting = this.flushSettingsWrites();
    }
    return this.settingsWriting;
  }

  private async flushSettingsWrites(): Promise<void> {
    try {
      while (this.settingsDirty) {
        this.settingsDirty = false;
        const snapshot = { ...this.settings };
        try {
          await writeWorkspaceSettings(this.storage, snapshot);
          this.settingsError = null;
          this.settingsFlushFailed = false;
        } catch (error) {
          this.settingsError = describeError(error, 'Não foi possível salvar settings.json.');
          this.settingsFlushFailed = true;
        }
      }
    } finally {
      this.settingsWriting = null;
    }
  }

  private async discardProjectWrites(slug: string): Promise<void> {
    const queue = this.projectWrites.get(slug);
    if (!queue) {
      return;
    }
    queue.pending = null;
    if (queue.running !== null) {
      await queue.running;
    }
    if (this.projectWrites.get(slug) === queue) {
      this.projectWrites.delete(slug);
    }
  }

  private queueProjectWrite(project: Project): void {
    if (this.deletingProjects.has(project.slug)) {
      return;
    }
    let queue = this.projectWrites.get(project.slug);
    if (!queue) {
      queue = { pending: null, running: null, failed: false };
      this.projectWrites.set(project.slug, queue);
    }
    queue.pending = project;

    if (queue.running !== null) {
      return;
    }

    queue.running = (async () => {
      while (queue.pending !== null) {
        const next = queue.pending;
        queue.pending = null;
        try {
          await saveProjectManifest(this.storage, next);
          this.projectWriteError = null;
          queue.failed = false;
        } catch (error) {
          this.projectWriteError = describeError(
            error,
            'Não foi possível salvar as alterações do setor.'
          );
          queue.failed = true;
        }
      }
      queue.running = null;
    })();
  }
}
