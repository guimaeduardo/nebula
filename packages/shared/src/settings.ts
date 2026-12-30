import { DEFAULT_LOCALE, isLocaleId, type LocaleId } from './locale';
import { isValidSlug } from './naming';
import {
  DEFAULT_POMODORO_PREFERENCES,
  parsePomodoroPreferences,
  type PomodoroPreferences
} from './pomodoro';
import { DEFAULT_THEME, isThemeId, type ThemeId } from './theme';

export interface WorkspaceSettings {
  version: 1;
  theme: ThemeId;
  /** Slug do último projeto aberto; null quando ainda não há seleção. */
  activeProject: string | null;
  locale: LocaleId;
  pomodoro: PomodoroPreferences;
  /** Widget do Pomodoro recolhido na barra lateral e na pílula flutuante. */
  pomodoroCollapsed: boolean;
}

export interface ParsedWorkspaceSettings {
  settings: WorkspaceSettings;
  issues: string[];
}

export const DEFAULT_WORKSPACE_SETTINGS: Readonly<WorkspaceSettings> = Object.freeze({
  version: 1,
  theme: DEFAULT_THEME,
  activeProject: null,
  locale: DEFAULT_LOCALE,
  pomodoro: DEFAULT_POMODORO_PREFERENCES,
  pomodoroCollapsed: false
});

export function createWorkspaceSettings(
  theme: ThemeId = DEFAULT_THEME,
  activeProject: string | null = null,
  pomodoro: PomodoroPreferences = DEFAULT_POMODORO_PREFERENCES,
  locale: LocaleId = DEFAULT_LOCALE,
  pomodoroCollapsed = false
): WorkspaceSettings {
  return {
    version: 1,
    theme,
    activeProject,
    locale,
    pomodoro: {
      focusMinutes: pomodoro.focusMinutes,
      shortBreakMinutes: pomodoro.shortBreakMinutes,
      longBreakMinutes: pomodoro.longBreakMinutes,
      longBreakEvery: pomodoro.longBreakEvery
    },
    pomodoroCollapsed
  };
}

export function parseWorkspaceSettings(
  value: unknown,
  options: { fallbackTheme?: ThemeId } = {}
): ParsedWorkspaceSettings {
  const fallbackTheme = isThemeId(options.fallbackTheme) ? options.fallbackTheme : DEFAULT_THEME;
  const issues: string[] = [];

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {
      settings: createWorkspaceSettings(fallbackTheme),
      issues: ['settings.json não contém um objeto válido; foram usados os valores padrão.']
    };
  }

  const record = value as Record<string, unknown>;
  if (record.version !== undefined && record.version !== 1) {
    issues.push('settings.json tem uma versão desconhecida; os campos reconhecidos foram mantidos.');
  }

  let theme = fallbackTheme;
  if (isThemeId(record.theme)) {
    theme = record.theme;
  } else if (record.theme !== undefined) {
    issues.push('O tema em settings.json é inválido; foi usado o tema de fallback.');
  }

  let activeProject: string | null = null;
  if (typeof record.activeProject === 'string' && isValidSlug(record.activeProject)) {
    activeProject = record.activeProject;
  } else if (record.activeProject !== undefined && record.activeProject !== null) {
    issues.push('O projeto ativo em settings.json é inválido e foi ignorado.');
  }

  let locale: LocaleId = DEFAULT_LOCALE;
  if (isLocaleId(record.locale)) {
    locale = record.locale;
  } else if (record.locale !== undefined) {
    issues.push(`O idioma em settings.json é inválido; foi usado ${DEFAULT_LOCALE}.`);
  }

  let pomodoro: PomodoroPreferences = { ...DEFAULT_POMODORO_PREFERENCES };
  if (record.pomodoro !== undefined) {
    const parsedPomodoro = parsePomodoroPreferences(record.pomodoro);
    pomodoro = parsedPomodoro.preferences;
    issues.push(...parsedPomodoro.issues);
  }

  let pomodoroCollapsed = false;
  if (typeof record.pomodoroCollapsed === 'boolean') {
    pomodoroCollapsed = record.pomodoroCollapsed;
  } else if (record.pomodoroCollapsed !== undefined) {
    issues.push('O estado recolhido do Pomodoro em settings.json é inválido; foi usado false.');
  }

  return {
    settings: { version: 1, theme, activeProject, locale, pomodoro, pomodoroCollapsed },
    issues
  };
}
