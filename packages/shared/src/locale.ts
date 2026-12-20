export const LOCALE_IDS = ['pt-BR', 'en'] as const;

export type LocaleId = (typeof LOCALE_IDS)[number];

export const DEFAULT_LOCALE: LocaleId = 'pt-BR';

export function isLocaleId(value: unknown): value is LocaleId {
  return typeof value === 'string' && (LOCALE_IDS as readonly string[]).includes(value);
}
