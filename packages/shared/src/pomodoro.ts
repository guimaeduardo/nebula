export type PomodoroMode = 'focus' | 'shortBreak' | 'longBreak';

export interface PomodoroPreferences {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakEvery: number;
}

export type PomodoroTaskRef =
  | {
      kind: 'note';
      projectSlug: string;
      path: string;
      label: string;
    }
  | {
      kind: 'kanban-card';
      projectSlug: string;
      path: string;
      cardId: string;
      label: string;
    };

export interface ParsedPomodoroPreferences {
  preferences: PomodoroPreferences;
  issues: string[];
}

type PreferenceKey = keyof PomodoroPreferences;

export const POMODORO_LIMITS = Object.freeze({
  focusMinutes: { min: 1, max: 180 },
  shortBreakMinutes: { min: 1, max: 120 },
  longBreakMinutes: { min: 1, max: 120 },
  longBreakEvery: { min: 1, max: 12 }
}) satisfies Readonly<Record<PreferenceKey, { min: number; max: number }>>;

export const DEFAULT_POMODORO_PREFERENCES: Readonly<PomodoroPreferences> = Object.freeze({
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakEvery: 4
});

const PREFERENCE_FIELDS: ReadonlyArray<{
  key: PreferenceKey;
  label: string;
}> = [
  { key: 'focusMinutes', label: 'A duração do foco' },
  { key: 'shortBreakMinutes', label: 'A duração da pausa curta' },
  { key: 'longBreakMinutes', label: 'A duração da pausa longa' },
  { key: 'longBreakEvery', label: 'O intervalo da pausa longa' }
];

const MINUTE_MS = 60_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readPreferenceField(key: PreferenceKey, value: unknown): number | null {
  const limits = POMODORO_LIMITS[key];
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < limits.min ||
    value > limits.max
  ) {
    return null;
  }
  return value;
}

export function isPomodoroMode(value: unknown): value is PomodoroMode {
  return value === 'focus' || value === 'shortBreak' || value === 'longBreak';
}

/**
 * Valida um conjunto completo de preferências vindo da UI.
 * Devolve null se qualquer campo estiver ausente ou fora dos limites.
 */
export function normalizePomodoroPreferences(value: unknown): PomodoroPreferences | null {
  if (!isRecord(value)) {
    return null;
  }
  const focusMinutes = readPreferenceField('focusMinutes', value.focusMinutes);
  const shortBreakMinutes = readPreferenceField('shortBreakMinutes', value.shortBreakMinutes);
  const longBreakMinutes = readPreferenceField('longBreakMinutes', value.longBreakMinutes);
  const longBreakEvery = readPreferenceField('longBreakEvery', value.longBreakEvery);
  if (
    focusMinutes === null ||
    shortBreakMinutes === null ||
    longBreakMinutes === null ||
    longBreakEvery === null
  ) {
    return null;
  }
  return { focusMinutes, shortBreakMinutes, longBreakMinutes, longBreakEvery };
}

/**
 * Lê preferências de settings.json de forma tolerante: campos ausentes usam o
 * padrão e campos inválidos são substituídos individualmente com um aviso.
 */
export function parsePomodoroPreferences(value: unknown): ParsedPomodoroPreferences {
  const preferences: PomodoroPreferences = { ...DEFAULT_POMODORO_PREFERENCES };
  if (!isRecord(value)) {
    return {
      preferences,
      issues: [
        'As preferências do Pomodoro em settings.json não contêm um objecto válido; foram usados os valores padrão.'
      ]
    };
  }

  const issues: string[] = [];
  for (const { key, label } of PREFERENCE_FIELDS) {
    const raw = value[key];
    if (raw === undefined) {
      continue;
    }
    const parsed = readPreferenceField(key, raw);
    if (parsed === null) {
      const limits = POMODORO_LIMITS[key];
      issues.push(
        `${label} em settings.json é inválida; foi usado o valor padrão (${DEFAULT_POMODORO_PREFERENCES[key]}). Limites: ${limits.min}–${limits.max}.`
      );
      continue;
    }
    preferences[key] = parsed;
  }

  return { preferences, issues };
}

export function pomodoroModeDurationMs(
  preferences: PomodoroPreferences,
  mode: PomodoroMode
): number {
  switch (mode) {
    case 'focus':
      return preferences.focusMinutes * MINUTE_MS;
    case 'shortBreak':
      return preferences.shortBreakMinutes * MINUTE_MS;
    case 'longBreak':
      return preferences.longBreakMinutes * MINUTE_MS;
  }
}

/**
 * Decide o próximo ciclo depois de uma conclusão natural.
 * `completedFocusSessions` já inclui o foco que acabou de terminar.
 */
export function nextPomodoroModeAfterCompletion(
  completedMode: PomodoroMode,
  completedFocusSessions: number,
  longBreakEvery: number
): PomodoroMode {
  if (completedMode !== 'focus') {
    return 'focus';
  }
  const interval = Number.isInteger(longBreakEvery) && longBreakEvery > 0 ? longBreakEvery : 4;
  return completedFocusSessions > 0 && completedFocusSessions % interval === 0
    ? 'longBreak'
    : 'shortBreak';
}

/** Formata o tempo restante arredondando para cima, para começar em 25:00. */
export function formatPomodoroTime(remainingMs: number): string {
  const safeMs = Number.isFinite(remainingMs) ? Math.max(0, remainingMs) : 0;
  const totalSeconds = Math.ceil(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
