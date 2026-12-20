import {
  DEFAULT_POMODORO_PREFERENCES,
  formatPomodoroTime,
  nextPomodoroModeAfterCompletion,
  normalizePomodoroPreferences,
  pomodoroModeDurationMs,
  type PomodoroMode,
  type PomodoroPreferences,
  type PomodoroTaskRef
} from '@nebula/shared';

export type PomodoroStatus = 'idle' | 'running' | 'paused';
export type FocusTaskResult = 'started' | 'already-active' | 'busy';

export interface PomodoroCompletion {
  id: number;
  completedMode: PomodoroMode;
  nextMode: PomodoroMode;
}

export interface FocusSessionCompletion {
  completedAt: string;
  durationMinutes: number;
  task: PomodoroTaskRef | null;
}

export interface PomodoroControllerOptions {
  preferences: PomodoroPreferences;
  persistPreferences: (preferences: PomodoroPreferences) => void;
  onFocusCompleted?: (completion: FocusSessionCompletion) => void;
}

const TICK_MS = 250;

function copyPreferences(preferences: PomodoroPreferences): PomodoroPreferences {
  return {
    focusMinutes: preferences.focusMinutes,
    shortBreakMinutes: preferences.shortBreakMinutes,
    longBreakMinutes: preferences.longBreakMinutes,
    longBreakEvery: preferences.longBreakEvery
  };
}

function sameTask(a: PomodoroTaskRef | null, b: PomodoroTaskRef): boolean {
  if (a === null || a.kind !== b.kind || a.projectSlug !== b.projectSlug || a.path !== b.path) {
    return false;
  }
  if (a.kind === 'kanban-card' && b.kind === 'kanban-card') {
    return a.cardId === b.cardId;
  }
  return true;
}

function copyTask(task: PomodoroTaskRef): PomodoroTaskRef {
  const label = task.label.trim().length > 0 ? task.label.trim() : task.path;
  if (task.kind === 'note') {
    return { kind: 'note', projectSlug: task.projectSlug, path: task.path, label };
  }
  return {
    kind: 'kanban-card',
    projectSlug: task.projectSlug,
    path: task.path,
    cardId: task.cardId,
    label
  };
}

/**
 * Timer de Pomodoro da aplicação. O estado de execução vive apenas em memória;
 * as preferências são validadas aqui e persistidas pelo WorkspaceController.
 */
export class PomodoroController {
  mode = $state<PomodoroMode>('focus');
  status = $state<PomodoroStatus>('idle');
  remainingMs = $state<number>(0);
  preferences = $state<PomodoroPreferences>({ ...DEFAULT_POMODORO_PREFERENCES });
  task = $state<PomodoroTaskRef | null>(null);
  completion = $state<PomodoroCompletion | null>(null);

  private timer: ReturnType<typeof setInterval> | null = null;
  private deadline = 0;
  private completionId = 0;
  private completedFocusSessions = 0;
  private activeFocusMinutes: number | null = null;

  constructor(private readonly options: PomodoroControllerOptions) {
    const initial = normalizePomodoroPreferences(options.preferences);
    if (initial !== null) {
      this.preferences = initial;
    }
    this.remainingMs = pomodoroModeDurationMs(this.preferences, this.mode);
  }

  get remainingSeconds(): number {
    return Math.max(0, Math.ceil(this.remainingMs / 1000));
  }

  get formattedRemaining(): string {
    return formatPomodoroTime(this.remainingMs);
  }

  start(): void {
    if (this.status === 'running') {
      return;
    }
    if (this.remainingMs <= 0) {
      this.remainingMs = pomodoroModeDurationMs(this.preferences, this.mode);
    }
    if (this.mode === 'focus' && this.status === 'idle') {
      this.activeFocusMinutes = this.preferences.focusMinutes;
    }
    this.completion = null;
    this.deadline = Date.now() + this.remainingMs;
    this.status = 'running';
    this.schedule();
  }

  pause(): void {
    if (this.status !== 'running') {
      return;
    }
    const remaining = Math.max(0, this.deadline - Date.now());
    this.clearTimer();
    if (remaining <= 0) {
      this.complete();
      return;
    }
    this.remainingMs = remaining;
    this.status = 'paused';
  }

  toggle(): void {
    if (this.status === 'running') {
      this.pause();
    } else {
      this.start();
    }
  }

  reset(): void {
    this.clearTimer();
    this.status = 'idle';
    this.remainingMs = pomodoroModeDurationMs(this.preferences, this.mode);
    this.completion = null;
    this.activeFocusMinutes = null;
  }

  selectMode(mode: PomodoroMode): void {
    this.clearTimer();
    this.mode = mode;
    this.status = 'idle';
    this.remainingMs = pomodoroModeDurationMs(this.preferences, mode);
    this.completion = null;
    this.activeFocusMinutes = null;
  }

  /**
   * Vincula uma tarefa e inicia um foco quando o timer está parado.
   * Nunca descarta um ciclo em andamento de outra tarefa.
   */
  focusTask(task: PomodoroTaskRef): FocusTaskResult {
    const nextTask = copyTask(task);
    if (this.status !== 'idle') {
      if (sameTask(this.task, nextTask)) {
        if (this.status === 'paused') {
          this.start();
        }
        return 'already-active';
      }
      return 'busy';
    }

    this.clearTimer();
    this.task = nextTask;
    this.mode = 'focus';
    this.status = 'idle';
    this.remainingMs = pomodoroModeDurationMs(this.preferences, 'focus');
    this.completion = null;
    this.activeFocusMinutes = this.preferences.focusMinutes;
    this.start();
    return 'started';
  }

  clearTask(): void {
    this.task = null;
  }

  dismissCompletion(): void {
    this.completion = null;
  }

  /** Actualiza as preferências e persiste apenas quando algo mudou. */
  updatePreferences(next: PomodoroPreferences): boolean {
    const normalized = normalizePomodoroPreferences(next);
    if (normalized === null) {
      return false;
    }
    const previous = this.preferences;
    if (
      previous.focusMinutes === normalized.focusMinutes &&
      previous.shortBreakMinutes === normalized.shortBreakMinutes &&
      previous.longBreakMinutes === normalized.longBreakMinutes &&
      previous.longBreakEvery === normalized.longBreakEvery
    ) {
      return true;
    }
    this.applyPreferences(normalized, previous);
    this.options.persistPreferences(copyPreferences(normalized));
    return true;
  }

  /** Carrega preferências do disco sem disparar novo salvamento. */
  syncPreferences(next: PomodoroPreferences): void {
    const normalized = normalizePomodoroPreferences(next);
    if (normalized === null) {
      return;
    }
    const previous = this.preferences;
    if (
      previous.focusMinutes === normalized.focusMinutes &&
      previous.shortBreakMinutes === normalized.shortBreakMinutes &&
      previous.longBreakMinutes === normalized.longBreakMinutes &&
      previous.longBreakEvery === normalized.longBreakEvery
    ) {
      return;
    }
    this.applyPreferences(normalized, previous);
  }

  dispose(): void {
    this.clearTimer();
  }

  private applyPreferences(next: PomodoroPreferences, previous: PomodoroPreferences): void {
    const pristine =
      this.status === 'idle' &&
      this.remainingMs === pomodoroModeDurationMs(previous, this.mode);
    this.preferences = next;
    if (pristine) {
      this.remainingMs = pomodoroModeDurationMs(next, this.mode);
    }
  }

  private schedule(): void {
    this.clearTimer();
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private tick(): void {
    if (this.status !== 'running') {
      return;
    }
    const remaining = Math.max(0, this.deadline - Date.now());
    this.remainingMs = remaining;
    if (remaining <= 0) {
      this.complete();
    }
  }

  private complete(): void {
    this.clearTimer();
    const completedMode = this.mode;
    const completedAt = new Date().toISOString();
    const focusDuration =
      completedMode === 'focus'
        ? (this.activeFocusMinutes ?? this.preferences.focusMinutes)
        : null;
    const completedTask =
      completedMode === 'focus' && this.task !== null ? copyTask(this.task) : null;
    if (completedMode === 'focus') {
      this.completedFocusSessions += 1;
      this.activeFocusMinutes = null;
    }
    const nextMode = nextPomodoroModeAfterCompletion(
      completedMode,
      this.completedFocusSessions,
      this.preferences.longBreakEvery
    );
    this.mode = nextMode;
    this.status = 'idle';
    this.remainingMs = pomodoroModeDurationMs(this.preferences, nextMode);
    this.completionId += 1;
    this.completion = { id: this.completionId, completedMode, nextMode };

    if (completedMode === 'focus' && focusDuration !== null) {
      try {
        this.options.onFocusCompleted?.({
          completedAt,
          durationMinutes: focusDuration,
          task: completedTask
        });
      } catch {
        // O registo de histórico nunca deve interromper a conclusão do ciclo.
      }
    }
  }
}
