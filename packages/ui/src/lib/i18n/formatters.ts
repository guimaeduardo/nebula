import { DEFAULT_LOCALE, type LocaleId } from '@nebula/shared';
import { resolveLocale } from './catalog.ts';

export type DateInput = Date | string | number;

function parseDateInput(value: DateInput): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly !== null) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    const date = new Date(year, month - 1, day, 12, 0, 0, 0);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatterLocale(locale?: LocaleId): LocaleId {
  return locale === undefined ? DEFAULT_LOCALE : resolveLocale(locale);
}

export function formatDate(
  value: DateInput,
  locale?: LocaleId,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }
): string {
  const date = parseDateInput(value);
  if (date === null) {
    return typeof value === 'string' ? value : '';
  }
  return new Intl.DateTimeFormat(formatterLocale(locale), options).format(date);
}

export function formatTime(
  value: DateInput,
  locale?: LocaleId,
  options: Intl.DateTimeFormatOptions = { timeStyle: 'short' }
): string {
  const date = parseDateInput(value);
  if (date === null) {
    return typeof value === 'string' ? value : '';
  }
  return new Intl.DateTimeFormat(formatterLocale(locale), options).format(date);
}

export function formatDateTime(
  value: DateInput,
  locale?: LocaleId,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }
): string {
  const date = parseDateInput(value);
  if (date === null) {
    return typeof value === 'string' ? value : '';
  }
  return new Intl.DateTimeFormat(formatterLocale(locale), options).format(date);
}

export function formatNumber(
  value: number,
  locale?: LocaleId,
  options: Intl.NumberFormatOptions = {}
): string {
  if (!Number.isFinite(value)) {
    return '';
  }
  return new Intl.NumberFormat(formatterLocale(locale), options).format(value);
}
