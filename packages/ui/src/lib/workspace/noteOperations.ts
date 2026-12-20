import { buildLinkResolver, type IndexedFileKind } from '@nebula/core-indexer';
import {
  DEFAULT_LOCALE,
  createArtifactId,
  extractTags,
  parseKanbanFile,
  slugify,
  type ProjectFileKind
} from '@nebula/shared';
import { serializeJson } from './templates';

export interface FileDescriptor {
  path: string;
  title: string;
  kind: ProjectFileKind;
}

export interface ExtractedNotePlan {
  title: string;
  path: string;
  content: string;
  linkText: string;
}

export interface KanbanSource {
  path: string;
  content: string;
}

export interface KanbanTargetInfo {
  available: boolean;
  path: string | null;
  title: string | null;
  columnTitle: string | null;
  reason: string;
}

export type KanbanCardPlan =
  | {
      ok: true;
      kanbanPath: string;
      kanbanTitle: string;
      columnTitle: string;
      cardId: string;
      content: string;
      message: string;
    }
  | { ok: false; reason: string };

const NO_KANBAN_REASON = 'Ainda não existe um Kanban válido neste projeto.';
const NO_COLUMN_REASON = 'O Kanban existente não tem uma coluna disponível para receber o Card.';
const NOTE_TITLE_MAX = 72;
const CARD_TITLE_MAX = 80;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function comparePaths(a: KanbanSource, b: KanbanSource): number {
  return a.path.localeCompare(b.path, DEFAULT_LOCALE, { numeric: true, sensitivity: 'base' });
}

function trimTitle(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }
  const cut = value.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trim();
}

/** Remove marcação simples da primeira linha para derivar um título legível. */
function stripInlineMarkdown(line: string): string {
  return line
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s*|[-+*]\s+\[[ xX]\]\s*|[-+*]\s+|\d+[.)]\s+)/, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, target: string, alias?: string) => alias ?? target)
    .replace(/[*_~`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function deriveTitle(source: string, fallback: string, maxLength = NOTE_TITLE_MAX): string {
  const firstLine = source.split(/\r?\n/).find((line) => line.trim().length > 0) ?? '';
  const cleaned = stripInlineMarkdown(firstLine.trim())
    .replace(/[[\]|#\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length === 0) {
    return fallback;
  }
  return trimTitle(cleaned, maxLength) || fallback;
}

function uniqueNoteTitle(base: string, files: readonly FileDescriptor[]): string {
  const resolve = buildLinkResolver(files);
  let candidate = base;
  let counter = 2;

  while (resolve(candidate).status !== 'unresolved' && counter < 10_000) {
    candidate = `${base} ${counter}`;
    counter += 1;
  }

  return candidate;
}

function uniqueNotePath(title: string, existingPaths: ReadonlySet<string>): string {
  const base = slugify(title, 'nota-extraida');
  let counter = 1;

  while (counter < 10_000) {
    const suffix = counter === 1 ? '' : `-${counter}`;
    const candidate = `notas/${base}${suffix}.md`;
    if (!existingPaths.has(candidate.toLowerCase())) {
      return candidate;
    }
    counter += 1;
  }

  throw new Error('Não foi possível gerar um nome único para a nova nota.');
}

function hasLeadingHeading(selection: string): boolean {
  const firstLine = selection.split(/\r?\n/).find((line) => line.trim().length > 0) ?? '';
  return /^\s{0,3}#\s+\S/.test(firstLine);
}

/**
 * Prepara a extração de uma seleção para uma nova nota, sem tocar no disco.
 * O título é escolhido de forma que `[[título]]` resolva apenas para a nova nota.
 */
export function planExtractedNote(
  selection: string,
  files: readonly FileDescriptor[]
): ExtractedNotePlan {
  const body = selection.replace(/\r\n/g, '\n').trim();
  if (body.length === 0) {
    throw new Error('A seleção está vazia.');
  }

  const title = uniqueNoteTitle(deriveTitle(body, 'Nota extraída'), files);
  const existingPaths = new Set(files.map((file) => file.path.toLowerCase()));
  const path = uniqueNotePath(title, existingPaths);

  let content: string;
  if (hasLeadingHeading(body)) {
    // Normaliza o H1 para que o título indexado seja exatamente o alvo do wikilink.
    const lines = body.split('\n');
    const headingIndex = lines.findIndex((line) => line.trim().length > 0);
    lines[headingIndex] = `# ${title}`;
    content = `${lines.join('\n')}\n`;
  } else {
    content = `# ${title}\n\n${body}\n`;
  }

  return {
    title,
    path,
    content,
    linkText: `[[${title}]]`
  };
}

/** Título legível derivado do alvo de um wikilink (inclui caminhos e extensões). */
export function wikilinkTargetTitle(target: string): string {
  const clean = target.trim();
  if (clean.startsWith('/') || clean.includes('\\')) {
    throw new Error('O alvo do wikilink não é um nome de nota válido.');
  }

  const segments = clean.split('/').filter((segment) => segment.length > 0);
  if (segments.length === 0 || segments.some((segment) => segment === '..')) {
    throw new Error('O alvo do wikilink não é um nome de nota válido.');
  }

  const baseName = (segments[segments.length - 1] ?? '')
    .replace(/\.(?:kanban|board)\.json$/i, '')
    .replace(/\.(?:md|json)$/i, '');

  return deriveTitle(baseName, 'Nova nota');
}

/**
 * Prepara uma nota vazia para um wikilink não resolvido. O título é derivado
 * do alvo e o caminho fica sempre em `notas/`.
 */
export function planNoteFromTarget(
  target: string,
  files: readonly FileDescriptor[]
): ExtractedNotePlan {
  const title = uniqueNoteTitle(wikilinkTargetTitle(target), files);
  const existingPaths = new Set(files.map((file) => file.path.toLowerCase()));
  const path = uniqueNotePath(title, existingPaths);

  return {
    title,
    path,
    content: `# ${title}\n\n`,
    linkText: `[[${title}]]`
  };
}

interface ResolvedKanbanTarget {
  source: KanbanSource;
  title: string;
  columnId: string;
  columnTitle: string;
}

function findKanbanTarget(sources: readonly KanbanSource[]): {
  target: ResolvedKanbanTarget | null;
  sawKanbanWithoutColumn: boolean;
} {
  let sawKanbanWithoutColumn = false;

  for (const source of [...sources].sort(comparePaths)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(source.content);
    } catch {
      continue;
    }

    const kanban = parseKanbanFile(parsed);
    if (kanban === null) {
      continue;
    }

    const column = kanban.columns[0];
    if (column === undefined) {
      sawKanbanWithoutColumn = true;
      continue;
    }

    return {
      target: {
        source,
        title: kanban.title,
        columnId: column.id,
        columnTitle: column.title
      },
      sawKanbanWithoutColumn
    };
  }

  return { target: null, sawKanbanWithoutColumn };
}

/** Indica se há um kanban válido com uma primeira coluna disponível. */
export function inspectKanbanSources(sources: readonly KanbanSource[]): KanbanTargetInfo {
  const { target, sawKanbanWithoutColumn } = findKanbanTarget(sources);
  if (target === null) {
    return {
      available: false,
      path: null,
      title: null,
      columnTitle: null,
      reason: sawKanbanWithoutColumn ? NO_COLUMN_REASON : NO_KANBAN_REASON
    };
  }

  return {
    available: true,
    path: target.source.path,
    title: target.title,
    columnTitle: target.columnTitle,
    reason: ''
  };
}

function uniqueCardId(cards: Record<string, unknown>): string {
  let id = createArtifactId('card');
  while (Object.prototype.hasOwnProperty.call(cards, id)) {
    id = createArtifactId('card');
  }
  return id;
}

/**
 * Cria o plano de envio de uma seleção para o primeiro kanban válido.
 * A alteração no JSON é mínima: preserva campos desconhecidos dos outros cards.
 */
export function planKanbanCard(
  selection: string,
  sourceNotePath: string,
  sources: readonly KanbanSource[]
): KanbanCardPlan {
  const body = selection.replace(/\r\n/g, '\n').trim();
  if (body.length === 0) {
    return { ok: false, reason: 'A seleção está vazia.' };
  }

  const { target, sawKanbanWithoutColumn } = findKanbanTarget(sources);
  if (target === null) {
    return {
      ok: false,
      reason: sawKanbanWithoutColumn ? NO_COLUMN_REASON : NO_KANBAN_REASON
    };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(target.source.content);
  } catch {
    return { ok: false, reason: NO_KANBAN_REASON };
  }

  const kanban = parseKanbanFile(parsedRaw);
  if (kanban === null || !isRecord(parsedRaw)) {
    return { ok: false, reason: NO_KANBAN_REASON };
  }

  const rawCards = isRecord(parsedRaw.cards) ? parsedRaw.cards : {};
  const cardId = uniqueCardId(rawCards);
  const title = deriveTitle(body, 'Card da nota', CARD_TITLE_MAX);
  const tags = [...new Set(extractTags(body).map((tag) => tag.tag))];
  const card = {
    id: cardId,
    title,
    description: body,
    tags,
    checklist: [],
    linkedNote: sourceNotePath
  };
  const targetColumn = kanban.columns.find((column) => column.id === target.columnId);
  if (targetColumn === undefined) {
    return { ok: false, reason: NO_COLUMN_REASON };
  }

  const rawColumns: unknown[] = Array.isArray(parsedRaw.columns) ? parsedRaw.columns : [];
  let columnUpdated = false;
  const columns: unknown[] = rawColumns.map((entry) => {
    if (!isRecord(entry) || entry.id !== target.columnId) {
      return entry;
    }
    columnUpdated = true;
    return { ...entry, cardIds: [...targetColumn.cardIds, cardId] };
  });
  if (!columnUpdated) {
    columns.push({ ...targetColumn, cardIds: [...targetColumn.cardIds, cardId] });
  }

  const updatedRaw = {
    ...parsedRaw,
    columns,
    cards: { ...rawCards, [cardId]: card }
  };

  if (parseKanbanFile(updatedRaw) === null || !Array.isArray(updatedRaw.columns)) {
    return { ok: false, reason: 'Não foi possível atualizar o Kanban com segurança.' };
  }

  return {
    ok: true,
    kanbanPath: target.source.path,
    kanbanTitle: target.title,
    columnTitle: target.columnTitle,
    cardId,
    content: serializeJson(updatedRaw),
    message: `Card “${title}” adicionado a “${target.title}” · ${target.columnTitle}.`
  };
}

/** Converte a lista de arquivos indexados para os descritores usados nestas regras. */
export function toFileDescriptors(
  files: readonly { path: string; title: string; kind: IndexedFileKind }[]
): FileDescriptor[] {
  return files.map((file) => ({ path: file.path, title: file.title, kind: file.kind }));
}
