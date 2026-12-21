import { isCardColor, parseKanbanFile } from './artifacts';
import type {
  CardColor,
  KanbanCard,
  KanbanChecklistItem,
  KanbanColumn,
  KanbanFile
} from './artifacts';
import { normalizeTag } from './content';
import { createArtifactId } from './naming';

export interface KanbanCardPatch {
  title?: string;
  description?: string;
  tags?: string[];
  dueDate?: string | null;
  linkedNote?: string | null;
  checklist?: KanbanChecklistItem[];
  color?: CardColor | null;
}

export interface KanbanWithColumn {
  kanban: KanbanFile;
  columnId: string;
}

export interface KanbanWithCard {
  kanban: KanbanFile;
  cardId: string;
}

export interface KanbanWithChecklistItem {
  kanban: KanbanFile;
  itemId: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function uniqueId(prefix: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let candidate = createArtifactId(prefix);
  while (used.has(candidate)) {
    candidate = createArtifactId(prefix);
  }
  return candidate;
}

function normalizeTags(tags: readonly string[]): string[] {
  const normalized = new Set<string>();
  for (const raw of tags) {
    const tag = normalizeTag(raw);
    if (tag !== null) {
      normalized.add(tag);
    }
  }
  return [...normalized];
}

function replaceCard(kanban: KanbanFile, cardId: string, card: KanbanCard): KanbanFile {
  return {
    ...kanban,
    cards: { ...kanban.cards, [cardId]: card }
  };
}

/** Adiciona uma coluna no fim. Devolve null quando o título é vazio ou já não há coluna. */
export function addColumn(kanban: KanbanFile, title: string): KanbanWithColumn | null {
  const cleanTitle = title.trim();
  if (cleanTitle.length === 0) {
    return null;
  }
  const columnId = uniqueId(
    'col',
    kanban.columns.map((column) => column.id)
  );
  const column: KanbanColumn = { id: columnId, title: cleanTitle, cardIds: [] };
  return {
    kanban: { ...kanban, columns: [...kanban.columns, column] },
    columnId
  };
}

export function renameColumn(kanban: KanbanFile, columnId: string, title: string): KanbanFile {
  const cleanTitle = title.trim();
  if (cleanTitle.length === 0) {
    return kanban;
  }
  let changed = false;
  const columns = kanban.columns.map((column) => {
    if (column.id !== columnId || column.title === cleanTitle) {
      return column;
    }
    changed = true;
    return { ...column, title: cleanTitle };
  });
  return changed ? { ...kanban, columns } : kanban;
}

/** Move uma coluna para imediatamente antes de `beforeColumnId`; null coloca no fim. */
export function moveColumn(
  kanban: KanbanFile,
  columnId: string,
  beforeColumnId: string | null
): KanbanFile {
  if (beforeColumnId === columnId) {
    return kanban;
  }
  const moving = kanban.columns.find((column) => column.id === columnId);
  if (moving === undefined) {
    return kanban;
  }
  const remaining = kanban.columns.filter((column) => column.id !== columnId);
  let index = remaining.length;
  if (beforeColumnId !== null) {
    const targetIndex = remaining.findIndex((column) => column.id === beforeColumnId);
    if (targetIndex !== -1) {
      index = targetIndex;
    }
  }
  const columns = [...remaining.slice(0, index), moving, ...remaining.slice(index)];
  return { ...kanban, columns };
}

/** Remove a coluna e os cards que só pertenciam a ela. */
export function deleteColumn(kanban: KanbanFile, columnId: string): KanbanFile {
  const target = kanban.columns.find((column) => column.id === columnId);
  if (target === undefined) {
    return kanban;
  }
  const remaining = kanban.columns.filter((column) => column.id !== columnId);
  const stillReferenced = new Set<string>();
  for (const column of remaining) {
    for (const id of column.cardIds) {
      stillReferenced.add(id);
    }
  }
  const removedCards = new Set(target.cardIds.filter((id) => !stillReferenced.has(id)));
  const cards: Record<string, KanbanCard> = {};
  for (const [id, card] of Object.entries(kanban.cards)) {
    if (!removedCards.has(id)) {
      cards[id] = card;
    }
  }
  return { ...kanban, columns: remaining, cards };
}

/** Cria um card no fim da coluna. Devolve null para título vazio ou coluna inexistente. */
export function addCard(kanban: KanbanFile, columnId: string, title: string): KanbanWithCard | null {
  const cleanTitle = title.trim();
  if (cleanTitle.length === 0) {
    return null;
  }
  const column = kanban.columns.find((entry) => entry.id === columnId);
  if (column === undefined) {
    return null;
  }
  const cardId = uniqueId(
    'card',
    Object.keys(kanban.cards).flatMap((key) => {
      const card = kanban.cards[key];
      return card === undefined ? [key] : [key, card.id];
    })
  );
  const card: KanbanCard = {
    id: cardId,
    title: cleanTitle,
    description: '',
    tags: [],
    checklist: []
  };
  return {
    kanban: {
      ...kanban,
      columns: kanban.columns.map((entry) =>
        entry.id === columnId ? { ...entry, cardIds: [...entry.cardIds, cardId] } : entry
      ),
      cards: { ...kanban.cards, [cardId]: card }
    },
    cardId
  };
}

export function updateCard(kanban: KanbanFile, cardId: string, patch: KanbanCardPatch): KanbanFile {
  const current = kanban.cards[cardId];
  if (current === undefined) {
    return kanban;
  }

  const next: KanbanCard = { ...current };
  if (patch.title !== undefined && patch.title.trim().length > 0) {
    next.title = patch.title.trim();
  }
  if (patch.description !== undefined) {
    next.description = patch.description;
  }
  if (patch.tags !== undefined) {
    next.tags = normalizeTags(patch.tags);
  }
  if (patch.dueDate !== undefined) {
    const dueDate = patch.dueDate === null ? '' : patch.dueDate.trim();
    if (dueDate.length === 0) {
      delete next.dueDate;
    } else {
      next.dueDate = dueDate;
    }
  }
  if (patch.linkedNote !== undefined) {
    const linkedNote = patch.linkedNote === null ? '' : patch.linkedNote.trim();
    if (linkedNote.length === 0) {
      delete next.linkedNote;
    } else {
      next.linkedNote = linkedNote;
    }
  }
  if (patch.checklist !== undefined) {
    next.checklist = patch.checklist.map((item) => ({ ...item }));
  }
  if (patch.color !== undefined) {
    if (patch.color === null) {
      delete next.color;
    } else if (isCardColor(patch.color)) {
      next.color = patch.color;
    }
  }

  return replaceCard(kanban, cardId, next);
}

export function deleteCard(kanban: KanbanFile, cardId: string): KanbanFile {
  if (kanban.cards[cardId] === undefined) {
    return kanban;
  }
  const cards = { ...kanban.cards };
  delete cards[cardId];
  return {
    ...kanban,
    columns: kanban.columns.map((column) =>
      column.cardIds.includes(cardId)
        ? { ...column, cardIds: column.cardIds.filter((id) => id !== cardId) }
        : column
    ),
    cards
  };
}

/**
 * Move um card para `targetColumnId`, imediatamente antes de `beforeCardId`.
 * `beforeCardId` null (ou inexistente no destino) insere no fim.
 */
export function moveCard(
  kanban: KanbanFile,
  cardId: string,
  targetColumnId: string,
  beforeCardId: string | null
): KanbanFile {
  if (kanban.cards[cardId] === undefined) {
    return kanban;
  }
  if (!kanban.columns.some((column) => column.id === targetColumnId)) {
    return kanban;
  }

  const withoutCard = kanban.columns.map((column) => ({
    ...column,
    cardIds: column.cardIds.filter((id) => id !== cardId)
  }));
  const columns = withoutCard.map((column) => {
    if (column.id !== targetColumnId) {
      return column;
    }
    let index = column.cardIds.length;
    if (beforeCardId !== null && beforeCardId !== cardId) {
      const targetIndex = column.cardIds.indexOf(beforeCardId);
      if (targetIndex !== -1) {
        index = targetIndex;
      }
    }
    return {
      ...column,
      cardIds: [...column.cardIds.slice(0, index), cardId, ...column.cardIds.slice(index)]
    };
  });
  return { ...kanban, columns };
}

export function addChecklistItem(
  kanban: KanbanFile,
  cardId: string,
  text: string
): KanbanWithChecklistItem | null {
  const card = kanban.cards[cardId];
  const cleanText = text.trim();
  if (card === undefined || cleanText.length === 0) {
    return null;
  }
  const itemId = uniqueId(
    'item',
    card.checklist.map((item) => item.id)
  );
  const item: KanbanChecklistItem = { id: itemId, text: cleanText, done: false };
  return {
    kanban: replaceCard(kanban, cardId, { ...card, checklist: [...card.checklist, item] }),
    itemId
  };
}

export function setChecklistItem(
  kanban: KanbanFile,
  cardId: string,
  itemId: string,
  patch: { text?: string; done?: boolean }
): KanbanFile {
  const card = kanban.cards[cardId];
  if (card === undefined) {
    return kanban;
  }
  let changed = false;
  const checklist = card.checklist.map((item) => {
    if (item.id !== itemId) {
      return item;
    }
    const next = { ...item };
    if (patch.text !== undefined) {
      next.text = patch.text;
    }
    if (patch.done !== undefined) {
      next.done = patch.done;
    }
    if (next.text !== item.text || next.done !== item.done) {
      changed = true;
    }
    return next;
  });
  return changed ? replaceCard(kanban, cardId, { ...card, checklist }) : kanban;
}

export function toggleChecklistItem(
  kanban: KanbanFile,
  cardId: string,
  itemId: string
): KanbanFile {
  const card = kanban.cards[cardId];
  if (card === undefined) {
    return kanban;
  }
  const target = card.checklist.find((item) => item.id === itemId);
  if (target === undefined) {
    return kanban;
  }
  const checklist = card.checklist.map((item) =>
    item.id === itemId ? { ...item, done: !item.done } : item
  );
  return replaceCard(kanban, cardId, { ...card, checklist });
}

export function removeChecklistItem(
  kanban: KanbanFile,
  cardId: string,
  itemId: string
): KanbanFile {
  const card = kanban.cards[cardId];
  if (card === undefined) {
    return kanban;
  }
  const checklist = card.checklist.filter((item) => item.id !== itemId);
  if (checklist.length === card.checklist.length) {
    return kanban;
  }
  return replaceCard(kanban, cardId, { ...card, checklist });
}

function mergeColumn(
  rawColumns: Map<string, Record<string, unknown>>,
  column: KanbanColumn
): Record<string, unknown> {
  const raw = rawColumns.get(column.id) ?? {};
  return {
    ...raw,
    id: column.id,
    title: column.title,
    cardIds: [...column.cardIds]
  };
}

function mergeChecklist(
  rawItems: Map<string, Record<string, unknown>>,
  items: KanbanChecklistItem[]
): Record<string, unknown>[] {
  return items.map((item) => {
    const raw = rawItems.get(item.id) ?? {};
    return { ...raw, id: item.id, text: item.text, done: item.done };
  });
}

function mergeCard(
  rawCard: Record<string, unknown> | undefined,
  card: KanbanCard
): Record<string, unknown> {
  const raw = rawCard ?? {};
  const rawChecklist = new Map<string, Record<string, unknown>>();
  if (Array.isArray(raw.checklist)) {
    for (const entry of raw.checklist) {
      if (isRecord(entry) && typeof entry.id === 'string') {
        rawChecklist.set(entry.id, entry);
      }
    }
  }

  const merged: Record<string, unknown> = {
    ...raw,
    id: card.id,
    title: card.title,
    description: card.description,
    tags: [...card.tags],
    checklist: mergeChecklist(rawChecklist, card.checklist)
  };

  if (card.dueDate !== undefined) {
    merged.dueDate = card.dueDate;
  } else {
    delete merged.dueDate;
  }
  if (card.linkedNote !== undefined) {
    merged.linkedNote = card.linkedNote;
  } else {
    delete merged.linkedNote;
  }
  if (card.color !== undefined && card.color !== null) {
    merged.color = card.color;
  } else {
    delete merged.color;
  }

  return merged;
}

function collectRawCards(rawRoot: Record<string, unknown>): Map<string, Record<string, unknown>> {
  const map = new Map<string, Record<string, unknown>>();
  if (!isRecord(rawRoot.cards)) {
    return map;
  }
  for (const [key, entry] of Object.entries(rawRoot.cards)) {
    if (!isRecord(entry)) {
      continue;
    }
    map.set(key, entry);
    if (typeof entry.id === 'string') {
      map.set(entry.id, entry);
    }
  }
  return map;
}

function mergeKanbanRaw(rawRoot: Record<string, unknown>, next: KanbanFile): Record<string, unknown> {
  const rawColumns = new Map<string, Record<string, unknown>>();
  if (Array.isArray(rawRoot.columns)) {
    for (const entry of rawRoot.columns) {
      if (isRecord(entry) && typeof entry.id === 'string') {
        rawColumns.set(entry.id, entry);
      }
    }
  }
  const rawCards = collectRawCards(rawRoot);
  const cards: Record<string, unknown> = {};
  for (const [cardId, card] of Object.entries(next.cards)) {
    cards[cardId] = mergeCard(rawCards.get(cardId), card);
  }

  return {
    ...rawRoot,
    id: next.id,
    title: next.title,
    columns: next.columns.map((column) => mergeColumn(rawColumns, column)),
    cards
  };
}

/**
 * Aplica uma mutação pura a um `.kanban.json` em bruto preservando campos
 * desconhecidos de topo, colunas, cards e itens de checklist. Devolve o JSON
 * formatado ou null se a entrada/saída não corresponder ao schema conhecido.
 */
export function applyKanbanMutation(
  rawJson: string,
  mutate: (kanban: KanbanFile) => KanbanFile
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
  const current = parseKanbanFile(parsed);
  if (current === null) {
    return null;
  }

  let next: KanbanFile;
  try {
    next = mutate(current);
  } catch {
    return null;
  }
  if (parseKanbanFile(next) === null) {
    return null;
  }

  const merged = mergeKanbanRaw(parsed, next);
  if (parseKanbanFile(merged) === null) {
    return null;
  }
  return `${JSON.stringify(merged, null, 2)}\n`;
}
