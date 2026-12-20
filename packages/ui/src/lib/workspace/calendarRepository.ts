import {
  CALENDAR_FILE,
  createEmptyCalendarFile,
  parseCalendarFile,
  projectFilePath,
  type CalendarFile
} from '@nebula/shared';
import { StorageError, type StorageAdapter } from '#lib/storage/index.ts';

export interface LoadedProjectCalendar {
  calendar: CalendarFile;
  raw: string | null;
  issue: string | null;
  exists: boolean;
}

function isNotFound(error: unknown): boolean {
  return error instanceof StorageError && error.code === 'not_found';
}

/** Lê `calendar.json` do projeto ativo. Arquivo ausente devolve um calendário vazio. */
export async function loadProjectCalendar(
  adapter: StorageAdapter,
  slug: string
): Promise<LoadedProjectCalendar> {
  let raw: string;
  try {
    raw = await adapter.readText(projectFilePath(slug, CALENDAR_FILE));
  } catch (error) {
    if (isNotFound(error)) {
      return {
        calendar: createEmptyCalendarFile(),
        raw: null,
        issue: null,
        exists: false
      };
    }
    throw error;
  }

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return {
      calendar: createEmptyCalendarFile(),
      raw: null,
      issue: 'calendar.json não contém JSON válido; o calendário está em modo de leitura.',
      exists: true
    };
  }

  const calendar = parseCalendarFile(value);
  if (calendar === null) {
    return {
      calendar: createEmptyCalendarFile(),
      raw: null,
      issue: 'calendar.json tem uma estrutura inválida; o calendário está em modo de leitura.',
      exists: true
    };
  }

  return { calendar, raw, issue: null, exists: true };
}

export function writeProjectCalendar(
  adapter: StorageAdapter,
  slug: string,
  raw: string
): Promise<void> {
  return adapter.writeText(projectFilePath(slug, CALENDAR_FILE), raw);
}
