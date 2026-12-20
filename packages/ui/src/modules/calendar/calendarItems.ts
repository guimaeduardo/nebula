import type { IndexedCalendarEntry } from '@nebula/core-indexer';
import { CALENDAR_WEEK_START, DEFAULT_LOCALE, type CalendarFile, type LocaleId } from '@nebula/shared';
import { getCatalog } from '../../lib/i18n/catalog.ts';
import { formatDate, formatNumber, formatTime } from '../../lib/i18n/formatters.ts';

export type CalendarItemKind = 'note' | 'card' | 'event' | 'pomodoro';

export interface CalendarItem {
  id: string;
  kind: CalendarItemKind;
  date: string;
  title: string;
  time: string | null;
  tags: string[];
  /** Nota, Kanban ou destino vinculado a uma sessão de foco. */
  path: string | null;
  cardId: string | null;
  eventId: string | null;
  detail: string;
}

const KIND_ORDER: Record<CalendarItemKind, number> = {
  note: 0,
  card: 1,
  event: 2,
  pomodoro: 3
};

function capitalize(value: string, locale: LocaleId): string {
  return value.length === 0
    ? value
    : `${value.charAt(0).toLocaleUpperCase(locale)}${value.slice(1)}`;
}

/** Constrói uma data local ao meio-dia para formatar chaves sem risco de mudar de dia. */
export function dateKeyToLocalDate(dateKey: string): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1, 12, 0, 0, 0);
}

export function formatMonthYear(dateKey: string, locale: LocaleId = DEFAULT_LOCALE): string {
  const value = formatDate(dateKey, locale, { month: 'long', year: 'numeric' });
  return capitalize(value, locale);
}

export function formatLongDate(dateKey: string, locale: LocaleId = DEFAULT_LOCALE): string {
  const value = formatDate(dateKey, locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  return capitalize(value, locale);
}

export function formatShortDate(dateKey: string, locale: LocaleId = DEFAULT_LOCALE): string {
  return formatDate(dateKey, locale, { day: '2-digit', month: 'short' });
}

export function formatWeekday(dateKey: string, locale: LocaleId = DEFAULT_LOCALE): string {
  return formatDate(dateKey, locale, { weekday: 'short' });
}

export function getWeekdayLabels(
  locale: LocaleId = DEFAULT_LOCALE,
  weekStartsOn: number = CALENDAR_WEEK_START
): string[] {
  const normalizedStart = Number.isInteger(weekStartsOn) && weekStartsOn >= 0 && weekStartsOn <= 6
    ? weekStartsOn
    : CALENDAR_WEEK_START;
  return Array.from({ length: 7 }, (_entry, index) => {
    const weekday = (normalizedStart + index) % 7;
    const reference = new Date(2024, 0, 7 + weekday, 12, 0, 0, 0);
    return formatDate(reference, locale, { weekday: 'short' });
  });
}

export function formatWeekRange(
  startKey: string,
  endKey: string,
  locale: LocaleId = DEFAULT_LOCALE
): string {
  const start = formatShortDate(startKey, locale);
  const end = formatShortDate(endKey, locale);
  const year = formatDate(endKey, locale, { year: 'numeric' });
  return `${start} – ${end} ${year}`;
}

function localTimeFromIso(iso: string, locale: LocaleId): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return formatTime(date, locale, { hour: '2-digit', minute: '2-digit' });
}

function compareItems(a: CalendarItem, b: CalendarItem, locale: LocaleId): number {
  const timeA = a.time ?? '';
  const timeB = b.time ?? '';
  if (timeA !== timeB) {
    if (timeA.length === 0) {
      return -1;
    }
    if (timeB.length === 0) {
      return 1;
    }
    return timeA.localeCompare(timeB);
  }
  if (a.kind !== b.kind) {
    return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  }
  return a.title.localeCompare(b.title, locale, { sensitivity: 'base' });
}

/** Combina metadados derivados pelo índice com eventos e sessões persistidos. */
export function buildCalendarItems(
  entries: readonly IndexedCalendarEntry[],
  calendar: CalendarFile,
  locale: LocaleId = DEFAULT_LOCALE
): CalendarItem[] {
  const catalog = getCatalog(locale);
  const items: CalendarItem[] = [];

  for (const entry of entries) {
    if (entry.kind === 'note') {
      items.push({
        id: `note:${entry.sourcePath}`,
        kind: 'note',
        date: entry.date,
        title: entry.title,
        time: null,
        tags: entry.tags,
        path: entry.sourcePath,
        cardId: null,
        eventId: null,
        detail: ''
      });
    } else if (entry.cardId !== null) {
      items.push({
        id: `card:${entry.sourcePath}:${entry.cardId}`,
        kind: 'card',
        date: entry.date,
        title: entry.title,
        time: null,
        tags: entry.tags,
        path: entry.sourcePath,
        cardId: entry.cardId,
        eventId: null,
        detail: ''
      });
    }
  }

  for (const event of calendar.events) {
    items.push({
      id: `event:${event.id}`,
      kind: 'event',
      date: event.date,
      title: event.title,
      time: event.time ?? null,
      tags: [],
      path: null,
      cardId: null,
      eventId: event.id,
      detail: event.notes ?? ''
    });
  }

  for (const session of calendar.pomodoroSessions) {
    items.push({
      id: `pomodoro:${session.id}`,
      kind: 'pomodoro',
      date: session.date,
      title: session.task?.label ?? catalog.calendar.focusSession,
      time: localTimeFromIso(session.completedAt, locale),
      tags: [],
      path: session.task?.path ?? null,
      cardId: session.task?.kind === 'kanban-card' ? session.task.cardId : null,
      eventId: null,
      detail: catalog.calendar.focusDuration(formatNumber(session.durationMinutes, locale))
    });
  }

  return items.sort((a, b) => {
    if (a.date !== b.date) {
      return a.date < b.date ? -1 : 1;
    }
    return compareItems(a, b, locale);
  });
}

export function groupItemsByDate(items: readonly CalendarItem[]): Map<string, CalendarItem[]> {
  const grouped = new Map<string, CalendarItem[]>();
  for (const item of items) {
    const existing = grouped.get(item.date);
    if (existing) {
      existing.push(item);
    } else {
      grouped.set(item.date, [item]);
    }
  }
  return grouped;
}

export function itemKindLabel(
  kind: CalendarItemKind,
  locale: LocaleId = DEFAULT_LOCALE
): string {
  return getCatalog(locale).calendar.kinds[kind];
}
