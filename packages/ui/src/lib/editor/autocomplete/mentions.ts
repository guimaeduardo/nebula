import { buildLinkResolver, type IndexedFile } from '@nebula/core-indexer';

export type MentionKind = 'wikilink' | 'tag';
export type MentionCandidateKind = 'note' | 'board' | 'tag';

export interface MentionMatch {
  kind: MentionKind;
  /** Início da substituição. Em wikilinks fica logo após `[[`. */
  from: number;
  /** Fim da substituição, normalmente a posição do cursor. */
  to: number;
  query: string;
}

export interface MentionCandidate {
  id: string;
  label: string;
  insertText: string;
  kind: MentionCandidateKind;
  description?: string;
}

export interface MentionInsertion {
  from: number;
  to: number;
  insert: string;
  /** Posição absoluta do cursor depois da conclusão. */
  caret: number;
}

const WIKILINK_INVALID_FRAGMENT = /[[\]|#]/;
const TAG_CHAR = /[\p{L}\p{N}_/-]/u;
const TAG_START = /[\p{L}\p{N}_]/u;
const TAG_BLOCKED_PREFIX = /[\p{L}\p{N}_/&#\\]/u;

function isEscaped(text: string, index: number): boolean {
  let backslashes = 0;
  for (let cursor = index - 1; cursor >= 0 && text[cursor] === '\\'; cursor -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

function foldSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

function lineStartAt(text: string, pos: number): number {
  const newline = text.lastIndexOf('\n', Math.max(0, pos - 1));
  return newline === -1 ? 0 : newline + 1;
}

function findWikilink(text: string, caret: number): MentionMatch | null {
  const lineStart = lineStartAt(text, caret);
  const before = text.slice(lineStart, caret);
  const open = before.lastIndexOf('[[');
  if (open === -1) {
    return null;
  }
  const query = before.slice(open + 2);
  if (WIKILINK_INVALID_FRAGMENT.test(query)) {
    return null;
  }
  return {
    kind: 'wikilink',
    from: lineStart + open + 2,
    to: caret,
    query
  };
}

function findTag(text: string, caret: number): MentionMatch | null {
  const lineStart = lineStartAt(text, caret);
  const before = text.slice(lineStart, caret);
  let hash = before.lastIndexOf('#');
  while (hash !== -1) {
    const previous = hash > 0 ? (before[hash - 1] ?? '') : '';
    const absoluteHash = lineStart + hash;
    if (
      (previous.length === 0 || !TAG_BLOCKED_PREFIX.test(previous)) &&
      !isEscaped(text, absoluteHash)
    ) {
      const query = before.slice(hash + 1);
      if ([...query].every((character) => TAG_CHAR.test(character))) {
        if (query.length === 0 || TAG_START.test(query[0] ?? '')) {
          return {
            kind: 'tag',
            from: absoluteHash,
            to: caret,
            query
          };
        }
      }
      return null;
    }
    hash = before.lastIndexOf('#', hash - 1);
  }
  return null;
}

/** Identifica o `[[wikilink` ou `#tag` ativo imediatamente antes do cursor. */
export function detectMention(text: string, caret: number): MentionMatch | null {
  const position = Math.max(0, Math.min(caret, text.length));
  const wikilink = findWikilink(text, position);
  const tag = findTag(text, position);
  if (wikilink === null) {
    return tag;
  }
  if (tag === null) {
    return wikilink;
  }
  return tag.from > wikilink.from ? tag : wikilink;
}

function completionTarget(file: IndexedFile, resolve: ReturnType<typeof buildLinkResolver>): string {
  const byTitle = /[[\]|#]/.test(file.title) ? null : resolve(file.title);
  if (byTitle?.status === 'resolved' && byTitle.targetPath === file.path) {
    return file.title;
  }
  return file.path;
}

/** Sugere notas e Boards existentes para um wikilink ativo. */
export function buildWikilinkCandidates(
  files: readonly IndexedFile[],
  currentPath: string | null,
  query: string
): MentionCandidate[] {
  const resolver = buildLinkResolver(files);
  const needle = foldSearch(query);

  return files
    .filter((file) => file.kind === 'note' || file.kind === 'board')
    .filter((file) => file.path !== currentPath)
    .filter((file) => {
      if (needle.length === 0) {
        return true;
      }
      return (
        foldSearch(file.title).includes(needle) || foldSearch(file.path).includes(needle)
      );
    })
    .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' }))
    .map((file) => ({
      id: `file:${file.path}`,
      label: file.title,
      insertText: completionTarget(file, resolver),
      kind: file.kind as 'note' | 'board',
      description: file.path
    }));
}

/** Sugere tags existentes para um `#` ativo. */
export function buildTagCandidates(
  tags: readonly string[],
  query: string
): MentionCandidate[] {
  const needle = foldSearch(query);
  const seen = new Set<string>();
  const candidates: MentionCandidate[] = [];

  for (const rawTag of tags) {
    const tag = rawTag.replace(/^#+/, '');
    const key = tag.toLowerCase();
    if (tag.length === 0 || seen.has(key)) {
      continue;
    }
    seen.add(key);
    if (needle.length > 0 && !foldSearch(tag).includes(needle)) {
      continue;
    }
    candidates.push({
      id: `tag:${key}`,
      label: `#${tag}`,
      insertText: `#${tag}`,
      kind: 'tag'
    });
  }

  return candidates.sort((a, b) =>
    a.label.localeCompare(b.label, 'pt-BR', { sensitivity: 'base' })
  );
}

export function buildMentionCandidates(
  match: MentionMatch,
  files: readonly IndexedFile[],
  tags: readonly string[],
  currentPath: string | null
): MentionCandidate[] {
  return match.kind === 'wikilink'
    ? buildWikilinkCandidates(files, currentPath, match.query)
    : buildTagCandidates(tags, match.query);
}

/** Calcula a substituição e o cursor final, preservando um `]]` já existente. */
export function mentionInsertion(
  text: string,
  match: MentionMatch,
  candidate: MentionCandidate
): MentionInsertion {
  if (match.kind === 'tag') {
    return {
      from: match.from,
      to: match.to,
      insert: candidate.insertText,
      caret: match.from + candidate.insertText.length
    };
  }

  const hasClosing = text.slice(match.to, match.to + 2) === ']]';
  const insert = hasClosing ? candidate.insertText : `${candidate.insertText}]]`;
  return {
    from: match.from,
    to: match.to,
    insert,
    caret: match.from + candidate.insertText.length + 2
  };
}

export function applyMentionCompletion(
  text: string,
  match: MentionMatch,
  candidate: MentionCandidate
): { text: string; caret: number } {
  const insertion = mentionInsertion(text, match, candidate);
  return {
    text: text.slice(0, insertion.from) + insertion.insert + text.slice(insertion.to),
    caret: insertion.caret
  };
}

export function moveMentionSelection(current: number, delta: number, count: number): number {
  if (count <= 0) {
    return 0;
  }
  return (current + delta + count) % count;
}

export interface MenuAnchor {
  left: number;
  top: number;
  bottom: number;
  height: number;
}

export interface MenuSize {
  width: number;
  height: number;
}

export interface MenuViewport {
  width: number;
  height: number;
}

export interface MenuPosition {
  left: number;
  top: number;
  placement: 'below' | 'above';
}

/** Posiciona o menu junto ao caret, trocando de lado e limitando-o à viewport. */
export function clampMenuPosition(
  anchor: MenuAnchor,
  menu: MenuSize,
  viewport: MenuViewport,
  margin = 8,
  gap = 4
): MenuPosition {
  const maxLeft = Math.max(margin, viewport.width - margin - menu.width);
  const left = Math.max(margin, Math.min(anchor.left, maxLeft));

  const belowTop = anchor.bottom + gap;
  const aboveTop = anchor.top - gap - menu.height;
  let top: number;
  let placement: MenuPosition['placement'];

  if (belowTop + menu.height <= viewport.height - margin) {
    top = belowTop;
    placement = 'below';
  } else if (aboveTop >= margin) {
    top = aboveTop;
    placement = 'above';
  } else {
    const maxTop = Math.max(margin, viewport.height - margin - menu.height);
    top = Math.max(margin, Math.min(belowTop, maxTop));
    placement = belowTop <= maxTop ? 'below' : 'above';
  }

  return { left, top, placement };
}
