import { browser } from '$app/env';
import { DEFAULT_THEME, THEME_IDS, isThemeId, type ThemeId } from '@nebula/shared';

/** Cache do tema efetivo para o script de pré-pintura e fallback offline. */
export const THEME_STORAGE_KEY = 'nebula.theme';

export interface ThemeOption {
  id: ThemeId;
}

/** Apenas IDs persistidos; os rótulos vêm do catálogo i18n conforme o locale. */
export const THEME_OPTIONS: readonly ThemeOption[] = THEME_IDS.map((id) => ({ id }));

export const themeState = $state<{ current: ThemeId }>({ current: DEFAULT_THEME });

export function readCachedTheme(): ThemeId | null {
  if (!browser) {
    return null;
  }

  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeId(stored) ? stored : null;
  } catch {
    return null;
  }
}

function readDocumentTheme(): ThemeId | null {
  if (!browser) {
    return null;
  }

  const current = document.documentElement.dataset.theme;
  return isThemeId(current) ? current : null;
}

/** Sincroniza o estado com o tema já aplicado pelo script inline de app.html. */
export function initTheme(): void {
  if (!browser) {
    return;
  }
  applyTheme(readCachedTheme() ?? readDocumentTheme() ?? DEFAULT_THEME, { cache: false });
}

/**
 * Aplica o tema à UI e atualiza a cache local. A decisão de qual tema usar
 * (global ou override do projeto) pertence ao controlador do workspace.
 */
export function applyTheme(theme: ThemeId, options: { cache?: boolean } = {}): void {
  if (!isThemeId(theme)) {
    return;
  }

  themeState.current = theme;

  if (!browser) {
    return;
  }

  document.documentElement.dataset.theme = theme;

  if (options.cache === false) {
    return;
  }

  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Sem cache local: o tema continua aplicado apenas nesta sessão.
  }
}
