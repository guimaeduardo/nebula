import type { IndexSourceFile } from '@nebula/core-indexer';
import {
  extractFirstHeading,
  parseContent,
  parseKanbanFile,
  type KanbanFile
} from '@nebula/shared';
import { loadProjectSources } from '#lib/index/loadProjectSources.ts';
import type { StorageAdapter } from '#lib/storage/index.ts';

export type WorkspaceSearchResultKind = 'note' | 'card';

export interface SearchProject {
  slug: string;
  name: string;
}

export interface SearchDocument {
  id: string;
  kind: WorkspaceSearchResultKind;
  projectSlug: string;
  projectName: string;
  /** Caminho relativo ao projeto, como esperado por `ProjectSession.selectFile`. */
  path: string;
  title: string;
  context: string;
  content: string;
  tags: string[];
  cardId?: string;
}

export interface WorkspaceSearchResult {
  id: string;
  kind: WorkspaceSearchResultKind;
  projectSlug: string;
  projectName: string;
  path: string;
  title: string;
  context: string;
  snippet: string;
  tags: string[];
  cardId?: string;
}

interface SearchableDocument extends SearchDocument {
  titleNorm: string;
  pathNorm: string;
  tagsNorm: string;
  contentNorm: string;
}

const MAX_QUERY_LENGTH = 160;
const SNIPPET_LENGTH = 148;

/** Normaliza para comparação: minúsculas e sem diacríticos. */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

function noteTitle(path: string, content: string): string {
  const heading = extractFirstHeading(content);
  if (heading !== null && heading.trim().length > 0) {
    return heading.trim();
  }
  const fileName = path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '');
  const words = fileName.replace(/[-_]+/g, ' ').trim();
  return words.length > 0 ? words.charAt(0).toLocaleUpperCase() + words.slice(1) : path;
}

function uniqueTags(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function kanbanDocuments(
  project: SearchProject,
  source: IndexSourceFile,
  content: string
): SearchDocument[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return [];
  }
  const kanban: KanbanFile | null = parseKanbanFile(parsed);
  if (kanban === null) {
    return [];
  }

  const documents: SearchDocument[] = [];
  const seen = new Set<string>();
  const addCard = (cardId: string, columnTitle: string): void => {
    if (seen.has(cardId)) {
      return;
    }
    const card = kanban.cards[cardId];
    if (card === undefined) {
      return;
    }
    seen.add(cardId);
    const parsedDescription = parseContent(card.description);
    const tags = uniqueTags([
      ...card.tags,
      ...parseContent(card.title).tags.map((entry) => entry.tag),
      ...parsedDescription.tags.map((entry) => entry.tag)
    ]);
    documents.push({
      id: `card:${project.slug}:${source.path}:${cardId}`,
      kind: 'card',
      projectSlug: project.slug,
      projectName: project.name,
      path: source.path,
      cardId,
      title: card.title,
      context:
        columnTitle.length > 0
          ? `${kanban.title} · ${columnTitle}`
          : `${kanban.title} · sem coluna`,
      content: card.description,
      tags
    });
  };

  for (const column of kanban.columns) {
    for (const cardId of column.cardIds) {
      addCard(cardId, column.title);
    }
  }
  for (const cardId of Object.keys(kanban.cards)) {
    addCard(cardId, '');
  }
  return documents;
}

/** Constrói os documentos pesquisáveis de um projeto a partir das fontes carregadas. */
export function createSearchDocuments(
  project: SearchProject,
  sources: readonly IndexSourceFile[],
  getOverride?: (projectSlug: string, path: string) => string | null
): SearchDocument[] {
  const documents: SearchDocument[] = [];

  for (const source of sources) {
    const override = getOverride?.(project.slug, source.path) ?? null;
    const content = override ?? source.content;

    if (source.kind === 'note') {
      const tags = uniqueTags(parseContent(content).tags.map((entry) => entry.tag));
      documents.push({
        id: `note:${project.slug}:${source.path}`,
        kind: 'note',
        projectSlug: project.slug,
        projectName: project.name,
        path: source.path,
        title: noteTitle(source.path, content),
        context: source.path,
        content,
        tags
      });
      continue;
    }

    if (source.kind === 'kanban') {
      documents.push(...kanbanDocuments(project, source, content));
    }
  }

  return documents;
}

function firstMatchIndex(content: string, needle: string): number {
  if (needle.length === 0) {
    return -1;
  }
  const direct = content.toLocaleLowerCase().indexOf(needle.toLocaleLowerCase());
  if (direct !== -1) {
    return direct;
  }
  // Fallback para consultas sem diacríticos: procura termo a termo no texto normalizado.
  const normalized = normalizeSearchText(content);
  const normalizedNeedle = normalizeSearchText(needle);
  if (normalizedNeedle.length === 0) {
    return -1;
  }
  return normalized.indexOf(normalizedNeedle);
}

function buildSnippet(content: string, query: string): string {
  const clean = content.replace(/\s+/g, ' ').trim();
  if (clean.length === 0) {
    return '';
  }

  const needle = query.trim().replace(/^#/, '').trim();
  const match = firstMatchIndex(clean, needle);
  if (match === -1) {
    return clean.length > SNIPPET_LENGTH ? `${clean.slice(0, SNIPPET_LENGTH).trimEnd()}…` : clean;
  }

  const half = Math.floor(SNIPPET_LENGTH / 2);
  const start = Math.max(0, match - half);
  const end = Math.min(clean.length, start + SNIPPET_LENGTH);
  const slice = clean.slice(start, end).trim();
  return `${start > 0 ? '… ' : ''}${slice}${end < clean.length ? ' …' : ''}`;
}

/** Índice em memória; a filtragem é síncrona e adequada à digitação em tempo real. */
export class WorkspaceSearchIndex {
  private readonly documents: SearchableDocument[];

  constructor(documents: readonly SearchDocument[]) {
    this.documents = documents.map((document) => ({
      ...document,
      titleNorm: normalizeSearchText(document.title),
      pathNorm: normalizeSearchText(document.path),
      tagsNorm: normalizeSearchText(document.tags.join(' ')),
      contentNorm: normalizeSearchText(document.content)
    }));
  }

  get size(): number {
    return this.documents.length;
  }

  search(rawQuery: string, limit = 40): WorkspaceSearchResult[] {
    const query = rawQuery.trim().replace(/^#/, '').slice(0, MAX_QUERY_LENGTH);
    if (query.length === 0) {
      return [];
    }

    const terms = normalizeSearchText(query)
      .split(/\s+/)
      .filter((term) => term.length > 0);
    if (terms.length === 0) {
      return [];
    }
    const phrase = normalizeSearchText(query);
    const matches: Array<{ document: SearchableDocument; score: number }> = [];

    for (const document of this.documents) {
      let score = 0;
      let matchesAll = true;

      for (const term of terms) {
        const inTitle = document.titleNorm.includes(term);
        const inPath = document.pathNorm.includes(term);
        const inTags = document.tagsNorm.includes(term);
        const inContent = document.contentNorm.includes(term);
        if (!inTitle && !inPath && !inTags && !inContent) {
          matchesAll = false;
          break;
        }
        if (inTitle) {
          score += document.titleNorm === term ? 140 : document.titleNorm.startsWith(term) ? 110 : 80;
        }
        if (inTags) {
          score += 60;
        }
        if (inPath) {
          score += 35;
        }
        if (inContent) {
          score += 20;
        }
      }

      if (!matchesAll) {
        continue;
      }
      if (document.titleNorm === phrase) {
        score += 120;
      } else if (document.titleNorm.includes(phrase)) {
        score += 50;
      }
      if (document.kind === 'card') {
        score += 4;
      }
      matches.push({ document, score });
    }

    return matches
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.document.title.localeCompare(b.document.title, 'pt-BR', {
            sensitivity: 'base',
            numeric: true
          })
      )
      .slice(0, Math.max(0, limit))
      .map(({ document }) => {
        const { titleNorm: _titleNorm, pathNorm: _pathNorm, tagsNorm: _tagsNorm, contentNorm: _contentNorm, ...result } =
          document;
        return {
          id: result.id,
          kind: result.kind,
          projectSlug: result.projectSlug,
          projectName: result.projectName,
          path: result.path,
          title: result.title,
          context: result.context,
          snippet: buildSnippet(result.content, query),
          tags: result.tags,
          ...(result.cardId === undefined ? {} : { cardId: result.cardId })
        };
      });
  }
}

/**
 * Carrega notas, tags e cards de todos os projetos via StorageAdapter.
 * `getOverride` permite usar o rascunho ainda no debounce do projeto ativo.
 */
export async function loadWorkspaceSearchIndex(
  adapter: StorageAdapter,
  projects: readonly SearchProject[],
  getOverride?: (projectSlug: string, path: string) => string | null
): Promise<WorkspaceSearchIndex> {
  const documents: SearchDocument[] = [];

  for (const project of projects) {
    const sources = await loadProjectSources(adapter, project.slug);
    documents.push(...createSearchDocuments(project, sources, getOverride));
  }

  return new WorkspaceSearchIndex(documents);
}
