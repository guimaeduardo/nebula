import { normalizeTag } from './content';

export type ProjectFileKind = 'note' | 'kanban' | 'board';

export const CARD_COLOR_IDS = [
  'red',
  'orange',
  'yellow',
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
  'slate',
  'cyan',
  'mint',
  'amber',
  'lavender'
] as const;

export type CardColor = (typeof CARD_COLOR_IDS)[number];

export function isCardColor(value: unknown): value is CardColor {
  return typeof value === 'string' && (CARD_COLOR_IDS as readonly string[]).includes(value);
}

export interface KanbanChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface KanbanCard {
  id: string;
  title: string;
  description: string;
  tags: string[];
  dueDate?: string | null;
  checklist: KanbanChecklistItem[];
  linkedNote?: string | null;
  color?: CardColor | null;
}

export interface KanbanColumn {
  id: string;
  title: string;
  cardIds: string[];
}

export interface KanbanFile {
  id: string;
  title: string;
  columns: KanbanColumn[];
  cards: Record<string, KanbanCard>;
}

export type BoardBlockType = 'text' | 'image' | 'note-ref';

export interface BoardBlock {
  id: string;
  type: BoardBlockType;
  x: number;
  y: number;
  w: number;
  h: number;
  content?: string;
  ref?: string;
  tags: string[];
}

export interface BoardEdge {
  id: string;
  from: string;
  to: string;
  label: string;
}

export interface BoardFile {
  id: string;
  title: string;
  width: number;
  height: number;
  blocks: BoardBlock[];
  edges: BoardEdge[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function readNormalizedTags(value: unknown): string[] {
  const tags = new Set<string>();
  for (const raw of readStringArray(value)) {
    const tag = normalizeTag(raw);
    if (tag !== null) {
      tags.add(tag);
    }
  }
  return [...tags];
}

function parseChecklist(value: unknown): KanbanChecklistItem[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const items: KanbanChecklistItem[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) {
      continue;
    }
    const id = readString(entry.id);
    const text = typeof entry.text === 'string' ? entry.text : null;
    if (id === null || text === null) {
      continue;
    }
    items.push({ id, text, done: entry.done === true });
  }
  return items;
}

/** Valida e normaliza um `.kanban.json`. Devolve null quando a estrutura raiz é inválida. */
export function parseKanbanFile(value: unknown): KanbanFile | null {
  if (!isRecord(value)) {
    return null;
  }

  const id = readString(value.id);
  const title = readString(value.title);
  if (id === null || title === null || !Array.isArray(value.columns) || !isRecord(value.cards)) {
    return null;
  }

  const columns: KanbanColumn[] = [];
  for (const entry of value.columns) {
    if (!isRecord(entry)) {
      continue;
    }
    const columnId = readString(entry.id);
    const columnTitle = readString(entry.title);
    if (columnId === null || columnTitle === null) {
      continue;
    }
    columns.push({
      id: columnId,
      title: columnTitle,
      cardIds: readStringArray(entry.cardIds)
    });
  }

  const cards: Record<string, KanbanCard> = {};
  for (const [key, entry] of Object.entries(value.cards)) {
    if (!isRecord(entry)) {
      continue;
    }
    const cardId = readString(entry.id) ?? key;
    const cardTitle = readString(entry.title);
    if (cardId === null || cardTitle === null) {
      continue;
    }
    cards[cardId] = {
      id: cardId,
      title: cardTitle,
      description: typeof entry.description === 'string' ? entry.description : '',
      tags: readNormalizedTags(entry.tags),
      ...(entry.dueDate === null || typeof entry.dueDate === 'string'
        ? { dueDate: entry.dueDate }
        : {}),
      checklist: parseChecklist(entry.checklist),
      ...(entry.linkedNote === null || typeof entry.linkedNote === 'string'
        ? { linkedNote: entry.linkedNote }
        : {}),
      ...(isCardColor(entry.color) ? { color: entry.color } : {})
    };
  }

  return { id, title, columns, cards };
}

/** Valida e normaliza um `.board.json`. Devolve null quando a estrutura raiz é inválida. */
export function parseBoardFile(value: unknown): BoardFile | null {
  if (!isRecord(value)) {
    return null;
  }

  const id = readString(value.id);
  const title = readString(value.title);
  if (
    id === null ||
    title === null ||
    !isFiniteNumber(value.width) ||
    value.width <= 0 ||
    !isFiniteNumber(value.height) ||
    value.height <= 0 ||
    !Array.isArray(value.blocks) ||
    !Array.isArray(value.edges)
  ) {
    return null;
  }

  const blocks: BoardBlock[] = [];
  for (const entry of value.blocks) {
    if (!isRecord(entry)) {
      continue;
    }
    const blockId = readString(entry.id);
    const type = entry.type;
    if (
      blockId === null ||
      (type !== 'text' && type !== 'image' && type !== 'note-ref') ||
      !isFiniteNumber(entry.x) ||
      !isFiniteNumber(entry.y) ||
      !isFiniteNumber(entry.w) ||
      !isFiniteNumber(entry.h)
    ) {
      continue;
    }
    blocks.push({
      id: blockId,
      type,
      x: entry.x,
      y: entry.y,
      w: entry.w,
      h: entry.h,
      ...(typeof entry.content === 'string' ? { content: entry.content } : {}),
      ...(typeof entry.ref === 'string' ? { ref: entry.ref } : {}),
      tags: readNormalizedTags(entry.tags)
    });
  }

  const edges: BoardEdge[] = [];
  for (const entry of value.edges) {
    if (!isRecord(entry)) {
      continue;
    }
    const edgeId = readString(entry.id);
    const from = readString(entry.from);
    const to = readString(entry.to);
    if (edgeId === null || from === null || to === null) {
      continue;
    }
    edges.push({
      id: edgeId,
      from,
      to,
      label: typeof entry.label === 'string' ? entry.label : ''
    });
  }

  return { id, title, width: value.width, height: value.height, blocks, edges };
}

/**
 * Classifica um caminho relativo ao projecto nos três tipos visíveis nesta etapa.
 * Caminhos fora de `notas/` e `boards/`, ou com extensão desconhecida, devolvem null.
 */
export function classifyProjectFilePath(projectRelativePath: string): ProjectFileKind | null {
  const lower = projectRelativePath.toLowerCase();
  if (lower.startsWith('notas/') && lower.endsWith('.md')) {
    return 'note';
  }
  if (lower.startsWith('boards/') && lower.endsWith('.kanban.json')) {
    return 'kanban';
  }
  if (lower.startsWith('boards/') && lower.endsWith('.board.json')) {
    return 'board';
  }
  return null;
}
