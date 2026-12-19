import { isValidSlug } from './naming';
import { DEFAULT_THEME, isThemeId, type ThemeId } from './theme';

export interface WorkspaceSettings {
  version: 1;
  theme: ThemeId;
  /** Slug do último projecto aberto; null quando ainda não há selecção. */
  activeProject: string | null;
}

export interface ParsedWorkspaceSettings {
  settings: WorkspaceSettings;
  issues: string[];
}

export const DEFAULT_WORKSPACE_SETTINGS: Readonly<WorkspaceSettings> = Object.freeze({
  version: 1,
  theme: DEFAULT_THEME,
  activeProject: null
});

export function createWorkspaceSettings(
  theme: ThemeId = DEFAULT_THEME,
  activeProject: string | null = null
): WorkspaceSettings {
  return { version: 1, theme, activeProject };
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
      issues: ['settings.json não contém um objecto válido; foram usados os valores padrão.']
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
    issues.push('O projecto activo em settings.json é inválido e foi ignorado.');
  }

  return { settings: { version: 1, theme, activeProject }, issues };
}
