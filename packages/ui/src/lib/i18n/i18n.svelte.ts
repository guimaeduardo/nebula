import { DEFAULT_LOCALE, isLocaleId, type LocaleId } from '@nebula/shared';
import { getCatalog } from './catalog.ts';
import { detectInitialLocale, persistLocale } from './localePreference.ts';

class I18nState {
  locale = $state<LocaleId>(detectInitialLocale());

  get catalog() {
    return getCatalog(this.locale);
  }

  setLocale(next: unknown): void {
    const resolved = isLocaleId(next) ? next : DEFAULT_LOCALE;
    this.locale = resolved;
    persistLocale(resolved);
  }
}

export const i18n = new I18nState();

export function setLocale(next: unknown): void {
  i18n.setLocale(next);
}
