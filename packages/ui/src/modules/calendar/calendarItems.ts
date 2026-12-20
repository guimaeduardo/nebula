import type { IndexedCalendarEntry } from '@nebula/core-indexer';
import type { CalendarFile } from '@nebula/shared';

export type CalendarItemKind = 'note' | 'card' | 'event' | 'pomodoro';

export interface CalendarItem {
  id: string;
  kind: CalendarItemKind;
  date: string;
  title: string;
  time: string | null;
  tags: string[];
  /** Nota, kanban ou destino vinculado a uma sessão de foco. */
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

const LONG_DATE = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric'
});

const MONTH_YEAR = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric'
});

const SHORT_DAY = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short'
});

const WEEK_DAY = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short'
});

function capitalize(value: string): string {
  return value.length === 0 ? value : `${value.charAt(0).toLocaleUpperCase('pt-BR')}${value.slice(1)}`;
}

/** Constrói uma data local ao meio-dia para formatar chaves sem risco de mudar de dia. */
export function dateKeyToLocalDate(dateKey: string): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1, 12, 0, 0, 0);
}

export function formatMonthYear(dateKey: string): string {
  return capitalize(MONTH_YEAR.format(dateKeyToLocalDate(dateKey)));
}

export function formatLongDate(dateKey: string): string {
  return capitalize(LONG_DATE.format(dateKeyToLocalDate(dateKey)));
}

export function formatShortDate(dateKey: string): string {
  return SHORT_DAY.format(dateKeyToLocalDate(dateKey)).replace('.', '');
}

export function formatWeekday(dateKey: string): string {
  return WEEK_DAY.format(dateKeyToLocalDate(dateKey)).replace('.', '');
}

export function formatWeekRange(startKey: string, endKey: string): string {
  return `${formatShortDate(startKey)} – ${formatShortDate(endKey)} ${endKey.slice(0, 4)}`;
}

function localTimeFromIso(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function compareItems(a: CalendarItem, b: CalendarItem): number {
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
  return a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' });
}

/** Combina metadados derivados pelo índice com eventos e sessões persistidos. */
export function buildCalendarItems(
  entries: readonly IndexedCalendarEntry[],
  calendar: CalendarFile
): CalendarItem[] {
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
      title: session.task?.label ?? 'Sessão de foco',
      time: localTimeFromIso(session.completedAt),
      tags: [],
      path: session.task?.path ?? null,
      cardId: session.task?.kind === 'kanban-card' ? session.task.cardId : null,
      eventId: null,
      detail: `${session.durationMinutes} min de foco`
    });
  }

  return items.sort((a, b) => {
    if (a.date !== b.date) {
      return a.date < b.date ? -1 : 1;
    }
    return compareItems(a, b);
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

export function itemKindLabel(kind: CalendarItemKind): string {
  switch (kind) {
    case 'note':
      return 'Nota diária';
    case 'card':
      return 'Card Kanban';
    case 'event':
      return 'Evento';
    case 'pomodoro':
      return 'Pomodoro';
  }
}
