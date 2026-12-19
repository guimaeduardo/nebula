export interface WikilinkOccurrence {
  /** Texto original, incluindo `[[` e `]]`. */
  raw: string;
  /** Alvo sem âncora nem rótulo. */
  target: string;
  heading: string | null;
  alias: string | null;
  start: number;
  end: number;
}

export interface TagOccurrence {
  /** Texto original, incluindo `#`. */
  raw: string;
  /** Forma canónica: minúsculas, sem `#`. */
  tag: string;
  start: number;
  end: number;
}

export interface ParsedContent {
  wikilinks: WikilinkOccurrence[];
  tags: TagOccurrence[];
}

const TAG_CHAR = /[\p{L}\p{N}_/-]/u;
const TAG_START = /[\p{L}\p{N}_]/u;
const TAG_EDGE_TRIM = /[-/]$/;
const TAG_BLOCKED_PREFIX = /[\p{L}\p{N}_/&#\\]/u;
const TAG_CANONICAL = /^[\p{L}\p{N}_](?:[\p{L}\p{N}_/-]*[\p{L}\p{N}_])?$/u;
const TAG_LEADING_HASHES = /^#+/;
const FENCE_OPEN = /^[ \t]{0,3}(`{3,}|~{3,})/;
const HEADING_ONE = /^[ \t]{0,3}#[ \t]+(.*?)(?:[ \t]+#+[ \t]*)?$/;

function isEscaped(text: string, index: number): boolean {
  let backslashes = 0;
  for (let cursor = index - 1; cursor >= 0 && text[cursor] === '\\'; cursor -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

function maskRange(chars: string[], start: number, end: number): void {
  for (let cursor = start; cursor < end; cursor += 1) {
    if (chars[cursor] !== '\n' && chars[cursor] !== '\r') {
      chars[cursor] = ' ';
    }
  }
}

/** Substitui blocos de código cercado por espaços, preservando índices e quebras de linha. */
function maskFencedCode(text: string): string {
  const chars = text.split('');
  let fence: { char: string; length: number } | null = null;
  let offset = 0;

  for (const rawLine of text.split('\n')) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    const lineStart = offset;
    const lineEnd = offset + line.length;
    offset += rawLine.length + 1;

    if (fence === null) {
      const opening = FENCE_OPEN.exec(line);
      if (opening !== null) {
        const marker = opening[1] ?? '';
        fence = { char: marker[0] ?? '`', length: marker.length };
        maskRange(chars, lineStart, lineEnd);
      }
      continue;
    }

    maskRange(chars, lineStart, lineEnd);
    const closing = new RegExp(`^[ \\t]{0,3}${fence.char}{${fence.length},}[ \\t]*$`);
    if (closing.test(line)) {
      fence = null;
    }
  }

  return chars.join('');
}

/** Substitui blocos e trechos de código inline por espaços, preservando índices. */
function maskCode(text: string): string {
  const masked = maskFencedCode(text);
  const chars = masked.split('');
  let cursor = 0;

  while (cursor < masked.length) {
    if (masked[cursor] !== '`') {
      cursor += 1;
      continue;
    }

    let runEnd = cursor;
    while (masked[runEnd] === '`') {
      runEnd += 1;
    }
    const runLength = runEnd - cursor;
    let search = runEnd;
    let closingEnd = -1;

    while (search < masked.length) {
      const next = masked.indexOf('`', search);
      if (next === -1) {
        break;
      }
      let nextEnd = next;
      while (masked[nextEnd] === '`') {
        nextEnd += 1;
      }
      if (nextEnd - next === runLength) {
        closingEnd = nextEnd;
        break;
      }
      search = nextEnd;
    }

    if (closingEnd === -1) {
      cursor = runEnd;
      continue;
    }

    maskRange(chars, cursor, closingEnd);
    cursor = closingEnd;
  }

  return chars.join('');
}

/** Normaliza uma tag (individual ou vinda de um array JSON). Devolve null se for inválida. */
export function normalizeTag(value: string): string | null {
  const trimmed = value.trim().replace(TAG_LEADING_HASHES, '').normalize('NFC').toLowerCase();
  if (!TAG_CANONICAL.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function extractWikilinks(text: string): WikilinkOccurrence[] {
  const masked = maskCode(text);
  const pattern = /\[\[([^\[\]\n]+?)\]\]/g;
  const links: WikilinkOccurrence[] = [];
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(masked)) !== null) {
    if (isEscaped(text, match.index)) {
      continue;
    }

    const inner = match[1] ?? '';
    const pipe = inner.indexOf('|');
    const beforeAlias = pipe === -1 ? inner : inner.slice(0, pipe);
    const aliasRaw = pipe === -1 ? null : inner.slice(pipe + 1).trim();
    const hash = beforeAlias.indexOf('#');
    const target = (hash === -1 ? beforeAlias : beforeAlias.slice(0, hash)).trim();
    const headingRaw = hash === -1 ? null : beforeAlias.slice(hash + 1).trim();

    if (target.length === 0) {
      continue;
    }

    links.push({
      raw: text.slice(match.index, match.index + match[0].length),
      target,
      heading: headingRaw !== null && headingRaw.length > 0 ? headingRaw : null,
      alias: aliasRaw !== null && aliasRaw.length > 0 ? aliasRaw : null,
      start: match.index,
      end: match.index + match[0].length
    });
  }

  return links;
}

export function extractTags(text: string): TagOccurrence[] {
  const masked = maskCode(text);
  const tags: TagOccurrence[] = [];
  let cursor = 0;

  while (cursor < masked.length) {
    if (masked[cursor] !== '#') {
      cursor += 1;
      continue;
    }

    const previous = cursor > 0 ? (masked[cursor - 1] ?? '') : '';
    if (previous.length > 0 && TAG_BLOCKED_PREFIX.test(previous)) {
      cursor += 1;
      continue;
    }
    if (isEscaped(text, cursor)) {
      cursor += 1;
      continue;
    }

    let end = cursor + 1;
    while (end < masked.length && TAG_CHAR.test(masked[end] ?? '')) {
      end += 1;
    }
    while (end > cursor + 1 && TAG_EDGE_TRIM.test(masked[end - 1] ?? '')) {
      end -= 1;
    }

    const first = masked[cursor + 1] ?? '';
    if (end === cursor + 1 || !TAG_START.test(first)) {
      cursor += 1;
      continue;
    }

    const raw = text.slice(cursor, end);
    const tag = normalizeTag(raw);
    if (tag === null) {
      cursor += 1;
      continue;
    }

    tags.push({ raw, tag, start: cursor, end });
    cursor = end;
  }

  return tags;
}

export function parseContent(text: string): ParsedContent {
  return { wikilinks: extractWikilinks(text), tags: extractTags(text) };
}

/** Extrai o primeiro título H1 fora de blocos de código. */
export function extractFirstHeading(text: string): string | null {
  const masked = maskFencedCode(text);
  for (const line of masked.split('\n')) {
    const match = HEADING_ONE.exec(line.replace(/\r$/, ''));
    if (match === null) {
      continue;
    }
    const title = (match[1] ?? '').trim();
    if (title.length > 0) {
      return title;
    }
  }
  return null;
}

