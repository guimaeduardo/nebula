import {
  DEFAULT_LOCALE,
  calendarDateFromDailyNotePath,
  extractFirstHeading,
  isCalendarDateKey,
  parseBoardFile,
  parseContent,
  parseKanbanFile,
  type BoardFile,
  type KanbanFile
} from '@nebula/shared';
import { buildProjectGraph, type GraphBuildReference } from './graph';
import { buildLinkResolver, stripArtifactExtension, type ResolvableFile } from './resolve';
import type {
  IndexedBacklink,
  IndexedCalendarEntry,
  IndexedFile,
  IndexedFileIssue,
  IndexedFileKind,
  IndexedOutgoingLink,
  IndexSourceFile,
  GraphEdgeKind,
  ProjectIndexSnapshot,
  TagSummary
} from './types';

interface CollectedLink {
  raw: string;
  target: string;
  heading: string | null;
  alias: string | null;
  start: number;
  end: number;
  context: string | null;
  excerpt: string;
}

interface CollectedReference {
  target: string;
  kind: Extract<GraphEdgeKind, 'note-ref' | 'linked-note'>;
}

interface WorkingFile {
  path: string;
  kind: IndexedFileKind;
  title: string;
  tags: Set<string>;
  links: CollectedLink[];
  references: CollectedReference[];
  calendarEntries: IndexedCalendarEntry[];
  issue: IndexedFileIssue | null;
  modifiedAt?: string;
}

const EXCERPT_BEFORE = 56;
const EXCERPT_AFTER = 64;

function comparePaths(a: string, b: string): number {
  return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, DEFAULT_LOCALE, { numeric: true, sensitivity: 'base' });
}

function fallbackTitle(path: string): string {
  const slash = path.lastIndexOf('/');
  const file = slash === -1 ? path : path.slice(slash + 1);
  const words = stripArtifactExtension(file).replace(/[-_]+/g, ' ').trim();
  if (words.length === 0) {
    return path;
  }
  return `${words.charAt(0).toLocaleUpperCase(DEFAULT_LOCALE)}${words.slice(1)}`;
}

function makeExcerpt(text: string, start: number, end: number): string {
  const from = Math.max(0, start - EXCERPT_BEFORE);
  const to = Math.min(text.length, end + EXCERPT_AFTER);
  const body = text.slice(from, to).replace(/\s+/g, ' ').trim();
  const prefix = from > 0 ? '… ' : '';
  const suffix = to < text.length ? ' …' : '';
  return `${prefix}${body}${suffix}`;
}

function invalidJson(path: string): WorkingFile {
  return {
    path,
    kind: 'note',
    title: fallbackTitle(path),
    tags: new Set(),
    links: [],
    references: [],
    calendarEntries: [],
    issue: { code: 'invalid_json', message: 'O arquivo não contém JSON válido.' }
  };
}

function collectTextField(
  text: string,
  context: string | null,
  tags: Set<string>,
  links: CollectedLink[]
): void {
  const parsed = parseContent(text);
  for (const tag of parsed.tags) {
    tags.add(tag.tag);
  }
  for (const link of parsed.wikilinks) {
    links.push({
      ...link,
      context,
      excerpt: makeExcerpt(text, link.start, link.end)
    });
  }
}

function collectKanban(
  source: IndexSourceFile,
  kanban: KanbanFile,
  tags: Set<string>,
  links: CollectedLink[],
  references: CollectedReference[]
): WorkingFile {
  const calendarEntries: IndexedCalendarEntry[] = [];
  for (const card of Object.values(kanban.cards)) {
    for (const tag of card.tags) {
      tags.add(tag);
    }
    const label = `Card “${card.title}”`;
    collectTextField(card.title, `${label} · título`, tags, links);
    if (card.description.length > 0) {
      collectTextField(card.description, `${label} · descrição`, tags, links);
    }
    const linkedNote = typeof card.linkedNote === 'string' ? card.linkedNote.trim() : '';
    if (linkedNote.length > 0) {
      references.push({ target: linkedNote, kind: 'linked-note' });
    }
    const dueDate = typeof card.dueDate === 'string' ? card.dueDate.trim() : '';
    if (isCalendarDateKey(dueDate)) {
      calendarEntries.push({
        date: dueDate,
        kind: 'kanban-card',
        sourcePath: source.path,
        title: card.title,
        cardId: card.id,
        tags: [...card.tags]
      });
    }
  }

  return {
    path: source.path,
    kind: source.kind,
    title: kanban.title,
    tags,
    links,
    references,
    calendarEntries,
    issue: null,
    ...(source.modifiedAt !== undefined ? { modifiedAt: source.modifiedAt } : {})
  };
}

function collectBoard(
  source: IndexSourceFile,
  board: BoardFile,
  tags: Set<string>,
  links: CollectedLink[],
  references: CollectedReference[]
): WorkingFile {
  for (const block of board.blocks) {
    for (const tag of block.tags) {
      tags.add(tag);
    }
    if (typeof block.content === 'string' && block.content.length > 0) {
      collectTextField(block.content, `Bloco ${block.id}`, tags, links);
    }
    if (block.type === 'note-ref' && typeof block.ref === 'string') {
      const ref = block.ref.trim();
      if (ref.length > 0) {
        references.push({ target: ref, kind: 'note-ref' });
      }
    }
  }

  return {
    path: source.path,
    kind: source.kind,
    title: board.title,
    tags,
    links,
    references,
    calendarEntries: [],
    issue: null,
    ...(source.modifiedAt !== undefined ? { modifiedAt: source.modifiedAt } : {})
  };
}

function collectJsonFile(source: IndexSourceFile): WorkingFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source.content);
  } catch {
    return { ...invalidJson(source.path), kind: source.kind };
  }

  const tags = new Set<string>();
  const links: CollectedLink[] = [];
  const references: CollectedReference[] = [];

  if (source.kind === 'kanban') {
    const kanban = parseKanbanFile(parsed);
    if (kanban !== null) {
      return collectKanban(source, kanban, tags, links, references);
    }
  } else {
    const board = parseBoardFile(parsed);
    if (board !== null) {
      return collectBoard(source, board, tags, links, references);
    }
  }

  return {
    path: source.path,
    kind: source.kind,
    title: fallbackTitle(source.path),
    tags,
    links,
    references,
    calendarEntries: [],
    issue: { code: 'invalid_schema', message: 'A estrutura do artefato JSON não é reconhecida.' },
    ...(source.modifiedAt !== undefined ? { modifiedAt: source.modifiedAt } : {})
  };
}

function collectFile(source: IndexSourceFile): WorkingFile {
  if (source.kind !== 'note') {
    return collectJsonFile(source);
  }

  const tags = new Set<string>();
  const links: CollectedLink[] = [];
  const references: CollectedReference[] = [];
  collectTextField(source.content, null, tags, links);
  const title = extractFirstHeading(source.content) ?? fallbackTitle(source.path);
  const dailyDate = calendarDateFromDailyNotePath(source.path);
  const calendarEntries: IndexedCalendarEntry[] =
    dailyDate === null
      ? []
      : [
          {
            date: dailyDate,
            kind: 'note',
            sourcePath: source.path,
            title,
            cardId: null,
            tags: [...tags].sort(compareText)
          }
        ];

  return {
    path: source.path,
    kind: source.kind,
    title,
    tags,
    links,
    references,
    calendarEntries,
    issue: null,
    ...(source.modifiedAt !== undefined ? { modifiedAt: source.modifiedAt } : {})
  };
}

function buildSnapshot(sources: ReadonlyMap<string, IndexSourceFile>): ProjectIndexSnapshot {
  const working = [...sources.values()]
    .map((source) => collectFile(source))
    .sort((a, b) => comparePaths(a.path, b.path));

  const resolvable: ResolvableFile[] = working.map((file) => ({
    path: file.path,
    title: file.title,
    kind: file.kind
  }));
  const resolve = buildLinkResolver(resolvable);
  const backlinksByTarget = new Map<string, IndexedBacklink[]>();
  const outgoingByPath = new Map<string, IndexedOutgoingLink[]>();
  const graphReferences: GraphBuildReference[] = [];

  for (const file of working) {
    const outgoing: IndexedOutgoingLink[] = [];

    for (const link of file.links) {
      const resolution = resolve(link.target);
      if (resolution.status === 'resolved' && resolution.targetPath !== null) {
        graphReferences.push({
          sourcePath: file.path,
          targetPath: resolution.targetPath,
          kind: 'wikilink'
        });
      }
      outgoing.push({
        raw: link.raw,
        target: link.target,
        heading: link.heading,
        alias: link.alias,
        start: link.start,
        end: link.end,
        context: link.context,
        status: resolution.status,
        targetPath: resolution.targetPath,
        candidates: resolution.candidates
      });

      if (resolution.status === 'resolved' && resolution.targetPath !== null) {
        const backlink: IndexedBacklink = {
          sourcePath: file.path,
          sourceTitle: file.title,
          raw: link.raw,
          target: link.target,
          heading: link.heading,
          alias: link.alias,
          excerpt: link.excerpt,
          context: link.context
        };
        const existing = backlinksByTarget.get(resolution.targetPath);
        if (existing) {
          existing.push(backlink);
        } else {
          backlinksByTarget.set(resolution.targetPath, [backlink]);
        }
      }
    }

    for (const reference of file.references) {
      const resolution = resolve(reference.target);
      if (resolution.status === 'resolved' && resolution.targetPath !== null) {
        graphReferences.push({
          sourcePath: file.path,
          targetPath: resolution.targetPath,
          kind: reference.kind
        });
      }
    }

    outgoingByPath.set(file.path, outgoing);
  }

  const files: IndexedFile[] = working.map((file) => ({
    path: file.path,
    kind: file.kind,
    title: file.title,
    tags: [...file.tags].sort(compareText),
    outgoing: outgoingByPath.get(file.path) ?? [],
    backlinks: backlinksByTarget.get(file.path) ?? [],
    issue: file.issue,
    ...(file.modifiedAt !== undefined ? { modifiedAt: file.modifiedAt } : {})
  }));

  const filesByTag = new Map<string, string[]>();
  for (const file of files) {
    for (const tag of file.tags) {
      const paths = filesByTag.get(tag);
      if (paths) {
        paths.push(file.path);
      } else {
        filesByTag.set(tag, [file.path]);
      }
    }
  }

  const tags: TagSummary[] = [...filesByTag.entries()]
    .map(([tag, filePaths]) => ({
      tag,
      filePaths: [...filePaths].sort(comparePaths),
      count: filePaths.length
    }))
    .sort((a, b) => compareText(a.tag, b.tag));

  const calendarEntries = working
    .flatMap((file) => file.calendarEntries)
    .sort((a, b) => {
      if (a.date !== b.date) {
        return a.date < b.date ? -1 : 1;
      }
      const byPath = comparePaths(a.sourcePath, b.sourcePath);
      if (byPath !== 0) {
        return byPath;
      }
      if (a.kind !== b.kind) {
        return a.kind < b.kind ? -1 : 1;
      }
      return compareText(a.cardId ?? a.title, b.cardId ?? b.title);
    });

  const graph = buildProjectGraph(
    files.map((file) => ({
      path: file.path,
      title: file.title,
      kind: file.kind,
      tags: file.tags
    })),
    graphReferences
  );

  return { files, tags, calendarEntries, graph };
}

export interface ProjectIndexChanges {
  remove?: readonly string[];
  upsert?: readonly IndexSourceFile[];
}

/**
 * Índice em memória de um projeto. Não faz I/O: recebe fontes já carregadas
 * pelo adaptador de armazenamento. Cada alteração reconstrói o snapshot derivado.
 */
export class ProjectIndex {
  private readonly sources = new Map<string, IndexSourceFile>();
  private snapshot: ProjectIndexSnapshot;

  constructor(initialFiles: readonly IndexSourceFile[] = []) {
    for (const file of initialFiles) {
      this.sources.set(file.path, file);
    }
    this.snapshot = buildSnapshot(this.sources);
  }

  /** Aplica remoções e upserts e reconstrói o snapshot uma única vez. */
  applyChanges(changes: ProjectIndexChanges): ProjectIndexSnapshot {
    let changed = false;
    for (const path of changes.remove ?? []) {
      if (this.sources.delete(path)) {
        changed = true;
      }
    }
    for (const file of changes.upsert ?? []) {
      this.sources.set(file.path, file);
      changed = true;
    }
    if (changed) {
      this.snapshot = buildSnapshot(this.sources);
    }
    return this.snapshot;
  }

  upsertFile(file: IndexSourceFile): ProjectIndexSnapshot {
    return this.applyChanges({ upsert: [file] });
  }

  removeFile(path: string): ProjectIndexSnapshot {
    return this.applyChanges({ remove: [path] });
  }

  getSnapshot(): ProjectIndexSnapshot {
    return this.snapshot;
  }
}
