import { DEFAULT_LOCALE, isLocaleId, type LocaleId } from '@nebula/shared';
import { getCatalog } from './catalog.ts';

class I18nState {
  locale = $state<LocaleId>(DEFAULT_LOCALE);

  get catalog() {
    return getCatalog(this.locale);
  }

  setLocale(next: unknown): void {
    this.locale = isLocaleId(next) ? next : DEFAULT_LOCALE;
  }
}

export const i18n = new I18nState();

export function setLocale(next: unknown): void {
  i18n.setLocale(next);
}
