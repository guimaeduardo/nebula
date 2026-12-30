import { DEFAULT_LOCALE, isLocaleId, type LocaleId } from '@nebula/shared';

export const LOCALE_STORAGE_KEY = 'nebula.locale';

export interface LocaleStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface NavigatorLanguageLike {
  language?: string | null;
  languages?: readonly string[] | null;
}

export interface LocaleDetectionOptions {
  storage?: LocaleStorageLike | null;
  navigator?: NavigatorLanguageLike | null;
}

function browserStorage(): LocaleStorageLike | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function browserNavigator(): NavigatorLanguageLike | null {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return null;
  }
  return navigator;
}

export function readStoredLocale(storage: LocaleStorageLike | null | undefined): LocaleId | null {
  if (!storage) {
    return null;
  }
  try {
    const stored = storage.getItem(LOCALE_STORAGE_KEY);
    return isLocaleId(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function detectBrowserLocale(navigatorLike: NavigatorLanguageLike | null | undefined): LocaleId | null {
  if (!navigatorLike) {
    return null;
  }
  const candidates: string[] = [];
  if (Array.isArray(navigatorLike.languages)) {
    candidates.push(...navigatorLike.languages);
  }
  if (typeof navigatorLike.language === 'string') {
    candidates.push(navigatorLike.language);
  }
  for (const candidate of candidates) {
    const normalized = candidate.trim().toLowerCase();
    if (normalized.length === 0) {
      continue;
    }
    return normalized.startsWith('pt') ? 'pt-BR' : 'en';
  }
  return null;
}

export function detectInitialLocale(options: LocaleDetectionOptions = {}): LocaleId {
  const storage = Object.hasOwn(options, 'storage') ? (options.storage ?? null) : browserStorage();
  const navigatorLike = Object.hasOwn(options, 'navigator')
    ? (options.navigator ?? null)
    : browserNavigator();
  return readStoredLocale(storage) ?? detectBrowserLocale(navigatorLike) ?? DEFAULT_LOCALE;
}

export function persistLocale(
  locale: LocaleId,
  storage: LocaleStorageLike | null | undefined = browserStorage()
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // localStorage pode estar indisponível ou cheio; o locale em memória continua válido.
  }
}
