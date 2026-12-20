import { createArtifactId } from './naming';

export const CALENDAR_FILE = 'calendar.json';
export const CALENDAR_VERSION = 1;
export const CALENDAR_WEEK_START = 1;
export const CALENDAR_EVENT_TITLE_MAX = 160;
export const CALENDAR_EVENT_NOTES_MAX = 4000;

export type CalendarTaskSnapshot =
  | { kind: 'note'; path: string; label: string }
  | { kind: 'kanban-card'; path: string; cardId: string; label: string };

export interface CalendarEvent {
  id: string;
  title: string;
  /** Data civil local no formato YYYY-MM-DD. */
  date: string;
  /** Hora local opcional no formato HH:MM. */
  time?: string;
  notes?: string;
}

export interface CalendarPomodoroSession {
  id: string;
  /** Data civil local do dia em que o foco terminou. */
  date: string;
  completedAt: string;
  durationMinutes: number;
  task: CalendarTaskSnapshot | null;
}

export interface CalendarFile {
  version: 1;
  events: CalendarEvent[];
  pomodoroSessions: CalendarPomodoroSession[];
}

export interface CalendarEventInput {
  title: string;
  date: string;
  time?: string | null;
  notes?: string | null;
}

export interface CalendarEventPatch {
  title?: string;
  date?: string;
  time?: string | null;
  notes?: string | null;
}

export interface CalendarPomodoroSessionInput {
  date: string;
  completedAt: string;
  durationMinutes: number;
  task: CalendarTaskSnapshot | null;
}

export interface CalendarWithEvent {
  calendar: CalendarFile;
  event: CalendarEvent;
}

export interface CalendarWithPomodoroSession {
  calendar: CalendarFile;
  session: CalendarPomodoroSession;
}

interface CalendarDateParts {
  year: number;
  month: number;
  day: number;
}

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAILY_NOTE_PATH_PATTERN = /^notas\/(\d{4}-\d{2}-\d{2})\.md$/i;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_DURATION_MINUTES = 24 * 60;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

function utcDate(year: number, month: number, day: number): Date {
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

function parseDateParts(value: string): CalendarDateParts | null {
  const match = DATE_KEY_PATTERN.exec(value);
  if (match === null) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const date = utcDate(year, month, day);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function formatUtcDate(date: Date): string {
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function dateFromParts(parts: CalendarDateParts): Date {
  return utcDate(parts.year, parts.month, parts.day);
}

export function isCalendarDateKey(value: unknown): value is string {
  return typeof value === 'string' && parseDateParts(value) !== null;
}

export function isCalendarTime(value: unknown): value is string {
  return typeof value === 'string' && TIME_PATTERN.test(value);
}

/** Converte um instante para a data civil local no formato YYYY-MM-DD. */
export function calendarDateKey(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Caminho canónico de uma nota diária; null se a data for inválida. */
export function calendarDailyNotePath(dateKey: string): string | null {
  return isCalendarDateKey(dateKey) ? `notas/${dateKey}.md` : null;
}

/** Extrai a data de `notas/YYYY-MM-DD.md`; null para qualquer outro caminho. */
export function calendarDateFromDailyNotePath(path: string): string | null {
  const match = DAILY_NOTE_PATH_PATTERN.exec(path);
  if (match === null) {
    return null;
  }
  const dateKey = match[1];
  return dateKey !== undefined && isCalendarDateKey(dateKey) ? dateKey : null;
}

/** Soma dias civis sem passar por fusos horários locais. */
export function addCalendarDays(dateKey: string, days: number): string {
  const parts = parseDateParts(dateKey);
  if (parts === null) {
    throw new Error(`Data de calendário inválida: "${dateKey}".`);
  }
  if (!Number.isInteger(days)) {
    throw new Error('O deslocamento de dias tem de ser inteiro.');
  }
  const date = dateFromParts(parts);
  date.setUTCDate(date.getUTCDate() + days);
  return formatUtcDate(date);
}

/** Soma meses civis, limitando o dia ao último dia do mês de destino. */
export function addCalendarMonths(dateKey: string, months: number): string {
  const parts = parseDateParts(dateKey);
  if (parts === null) {
    throw new Error(`Data de calendário inválida: "${dateKey}".`);
  }
  if (!Number.isInteger(months)) {
    throw new Error('O deslocamento de meses tem de ser inteiro.');
  }
  const absoluteMonth = parts.year * 12 + (parts.month - 1) + months;
  const year = Math.floor(absoluteMonth / 12);
  const monthIndex = absoluteMonth - year * 12;
  const month = monthIndex + 1;
  const lastDay = utcDate(year, month + 1, 0).getUTCDate();
  const day = Math.min(parts.day, lastDay);
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

export function startOfCalendarWeek(dateKey: string, weekStartsOn = CALENDAR_WEEK_START): string {
  const parts = parseDateParts(dateKey);
  if (parts === null) {
    throw new Error(`Data de calendário inválida: "${dateKey}".`);
  }
  if (!Number.isInteger(weekStartsOn) || weekStartsOn < 0 || weekStartsOn > 6) {
    throw new Error('O início da semana tem de estar entre 0 (domingo) e 6 (sábado).');
  }
  const weekday = dateFromParts(parts).getUTCDay();
  const offset = (weekday - weekStartsOn + 7) % 7;
  return addCalendarDays(dateKey, -offset);
}

export function buildWeek(dateKey: string, weekStartsOn = CALENDAR_WEEK_START): string[] {
  const start = startOfCalendarWeek(dateKey, weekStartsOn);
  return Array.from({ length: 7 }, (_entry, index) => addCalendarDays(start, index));
}

export function buildMonthGrid(dateKey: string, weekStartsOn = CALENDAR_WEEK_START): string[] {
  const parts = parseDateParts(dateKey);
  if (parts === null) {
    throw new Error(`Data de calendário inválida: "${dateKey}".`);
  }
  const firstOfMonth = `${pad(parts.year, 4)}-${pad(parts.month)}-01`;
  const start = startOfCalendarWeek(firstOfMonth, weekStartsOn);
  return Array.from({ length: 42 }, (_entry, index) => addCalendarDays(start, index));
}

export function createEmptyCalendarFile(): CalendarFile {
  return { version: CALENDAR_VERSION, events: [], pomodoroSessions: [] };
}

function normalizeTitle(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const title = value.trim().replace(/\s+/g, ' ');
  return title.length > 0 && title.length <= CALENDAR_EVENT_TITLE_MAX ? title : null;
}

function normalizeNotes(value: unknown): string | undefined | null {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'string') {
    return null;
  }
  const notes = value.trim();
  if (notes.length === 0) {
    return undefined;
  }
  return notes.length <= CALENDAR_EVENT_NOTES_MAX ? notes : null;
}

function normalizeTime(value: unknown): string | undefined | null {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'string') {
    return null;
  }
  const time = value.trim();
  if (time.length === 0) {
    return undefined;
  }
  return isCalendarTime(time) ? time : null;
}

function normalizeTask(value: unknown): CalendarTaskSnapshot | null | undefined {
  if (value === null || value === undefined) {
    return null;
  }
  if (!isRecord(value)) {
    return undefined;
  }
  const path = typeof value.path === 'string' && value.path.trim().length > 0 ? value.path.trim() : null;
  if (path === null) {
    return undefined;
  }
  const rawLabel = typeof value.label === 'string' ? value.label.trim() : '';
  const label = rawLabel.length > 0 ? rawLabel : path;
  if (value.kind === 'note') {
    return { kind: 'note', path, label };
  }
  if (value.kind === 'kanban-card') {
    const cardId = typeof value.cardId === 'string' && value.cardId.trim().length > 0
      ? value.cardId.trim()
      : null;
    if (cardId === null) {
      return undefined;
    }
    return { kind: 'kanban-card', path, cardId, label };
  }
  return undefined;
}

function parseEvent(value: unknown): CalendarEvent | null {
  if (!isRecord(value)) {
    return null;
  }
  const id = typeof value.id === 'string' && value.id.trim().length > 0 ? value.id.trim() : null;
  const title = normalizeTitle(value.title);
  const date = isCalendarDateKey(value.date) ? value.date : null;
  if (id === null || title === null || date === null) {
    return null;
  }
  const time = normalizeTime(value.time);
  const notes = normalizeNotes(value.notes);
  if (time === null || notes === null) {
    return null;
  }
  return {
    id,
    title,
    date,
    ...(time !== undefined ? { time } : {}),
    ...(notes !== undefined ? { notes } : {})
  };
}

function parsePomodoroSession(value: unknown): CalendarPomodoroSession | null {
  if (!isRecord(value)) {
    return null;
  }
  const id = typeof value.id === 'string' && value.id.trim().length > 0 ? value.id.trim() : null;
  const date = isCalendarDateKey(value.date) ? value.date : null;
  const completedAt =
    typeof value.completedAt === 'string' && !Number.isNaN(Date.parse(value.completedAt))
      ? value.completedAt
      : null;
  const durationMinutes =
    typeof value.durationMinutes === 'number' &&
    Number.isInteger(value.durationMinutes) &&
    value.durationMinutes > 0 &&
    value.durationMinutes <= MAX_DURATION_MINUTES
      ? value.durationMinutes
      : null;
  const task = normalizeTask(value.task);
  if (id === null || date === null || completedAt === null || durationMinutes === null || task === undefined) {
    return null;
  }
  return { id, date, completedAt, durationMinutes, task };
}

/** Valida e normaliza um `calendar.json`. Devolve null quando a raiz é inválida. */
export function parseCalendarFile(value: unknown): CalendarFile | null {
  if (!isRecord(value) || value.version !== CALENDAR_VERSION) {
    return null;
  }
  if (!Array.isArray(value.events) || !Array.isArray(value.pomodoroSessions)) {
    return null;
  }

  const events: CalendarEvent[] = [];
  const eventIds = new Set<string>();
  for (const entry of value.events) {
    const event = parseEvent(entry);
    if (event !== null && !eventIds.has(event.id)) {
      eventIds.add(event.id);
      events.push(event);
    }
  }

  const pomodoroSessions: CalendarPomodoroSession[] = [];
  const sessionIds = new Set<string>();
  for (const entry of value.pomodoroSessions) {
    const session = parsePomodoroSession(entry);
    if (session !== null && !sessionIds.has(session.id)) {
      sessionIds.add(session.id);
      pomodoroSessions.push(session);
    }
  }

  return { version: CALENDAR_VERSION, events, pomodoroSessions };
}

function uniqueId(prefix: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let candidate = createArtifactId(prefix);
  while (used.has(candidate)) {
    candidate = createArtifactId(prefix);
  }
  return candidate;
}

export function addCalendarEvent(
  calendar: CalendarFile,
  input: CalendarEventInput
): CalendarWithEvent | null {
  const title = normalizeTitle(input.title);
  const date = isCalendarDateKey(input.date) ? input.date : null;
  const time = normalizeTime(input.time);
  const notes = normalizeNotes(input.notes);
  if (title === null || date === null || time === null || notes === null) {
    return null;
  }
  const event: CalendarEvent = {
    id: uniqueId('evt', calendar.events.map((entry) => entry.id)),
    title,
    date,
    ...(time !== undefined ? { time } : {}),
    ...(notes !== undefined ? { notes } : {})
  };
  return { calendar: { ...calendar, events: [...calendar.events, event] }, event };
}

export function updateCalendarEvent(
  calendar: CalendarFile,
  eventId: string,
  patch: CalendarEventPatch
): CalendarFile {
  const current = calendar.events.find((entry) => entry.id === eventId);
  if (current === undefined) {
    return calendar;
  }

  let title = current.title;
  if (patch.title !== undefined) {
    const normalized = normalizeTitle(patch.title);
    if (normalized === null) {
      return calendar;
    }
    title = normalized;
  }

  let date = current.date;
  if (patch.date !== undefined) {
    if (!isCalendarDateKey(patch.date)) {
      return calendar;
    }
    date = patch.date;
  }

  let time: string | undefined = current.time;
  if (patch.time !== undefined) {
    const normalized = normalizeTime(patch.time);
    if (normalized === null) {
      return calendar;
    }
    time = normalized;
  }

  let notes: string | undefined = current.notes;
  if (patch.notes !== undefined) {
    const normalized = normalizeNotes(patch.notes);
    if (normalized === null) {
      return calendar;
    }
    notes = normalized;
  }

  if (
    title === current.title &&
    date === current.date &&
    time === current.time &&
    notes === current.notes
  ) {
    return calendar;
  }

  const next: CalendarEvent = {
    id: current.id,
    title,
    date,
    ...(time !== undefined ? { time } : {}),
    ...(notes !== undefined ? { notes } : {})
  };
  return {
    ...calendar,
    events: calendar.events.map((entry) => (entry.id === eventId ? next : entry))
  };
}

export function deleteCalendarEvent(calendar: CalendarFile, eventId: string): CalendarFile {
  const events = calendar.events.filter((entry) => entry.id !== eventId);
  return events.length === calendar.events.length ? calendar : { ...calendar, events };
}

export function addPomodoroSession(
  calendar: CalendarFile,
  input: CalendarPomodoroSessionInput
): CalendarWithPomodoroSession | null {
  const session = parsePomodoroSession({
    ...input,
    id: uniqueId('pomo', calendar.pomodoroSessions.map((entry) => entry.id))
  });
  if (session === null) {
    return null;
  }
  return {
    calendar: { ...calendar, pomodoroSessions: [...calendar.pomodoroSessions, session] },
    session
  };
}

function mergeEventRaw(raw: Record<string, unknown> | undefined, event: CalendarEvent): Record<string, unknown> {
  const merged: Record<string, unknown> = {
    ...(raw ?? {}),
    id: event.id,
    title: event.title,
    date: event.date
  };
  if (event.time !== undefined) {
    merged.time = event.time;
  } else {
    delete merged.time;
  }
  if (event.notes !== undefined) {
    merged.notes = event.notes;
  } else {
    delete merged.notes;
  }
  return merged;
}

function mergeSessionRaw(
  raw: Record<string, unknown> | undefined,
  session: CalendarPomodoroSession
): Record<string, unknown> {
  return {
    ...(raw ?? {}),
    id: session.id,
    date: session.date,
    completedAt: session.completedAt,
    durationMinutes: session.durationMinutes,
    task: session.task === null ? null : { ...session.task }
  };
}

function indexRawById(value: unknown): Map<string, Record<string, unknown>> {
  const result = new Map<string, Record<string, unknown>>();
  if (!Array.isArray(value)) {
    return result;
  }
  for (const entry of value) {
    if (isRecord(entry) && typeof entry.id === 'string') {
      result.set(entry.id, entry);
    }
  }
  return result;
}

/**
 * Aplica uma mutação pura ao conteúdo em bruto de `calendar.json`, preservando
 * campos desconhecidos no topo e nas entradas conhecidas.
 */
export function applyCalendarMutation(
  rawJson: string,
  mutate: (calendar: CalendarFile) => CalendarFile
): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) {
    return null;
  }
  const current = parseCalendarFile(parsed);
  if (current === null) {
    return null;
  }

  let next: CalendarFile;
  try {
    next = mutate(current);
  } catch {
    return null;
  }
  if (parseCalendarFile(next) === null) {
    return null;
  }

  const rawEvents = indexRawById(parsed.events);
  const rawSessions = indexRawById(parsed.pomodoroSessions);
  const merged = {
    ...parsed,
    version: CALENDAR_VERSION,
    events: next.events.map((event) => mergeEventRaw(rawEvents.get(event.id), event)),
    pomodoroSessions: next.pomodoroSessions.map((session) =>
      mergeSessionRaw(rawSessions.get(session.id), session)
    )
  };
  if (parseCalendarFile(merged) === null) {
    return null;
  }
  return `${JSON.stringify(merged, null, 2)}\n`;
}

export function serializeCalendarFile(calendar: CalendarFile): string {
  return `${JSON.stringify(calendar, null, 2)}\n`;
}
