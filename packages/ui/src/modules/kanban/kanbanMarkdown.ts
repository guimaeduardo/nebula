import { extractTags, extractWikilinks } from '@nebula/shared';

export type KanbanInlineToken =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'strong'; text: string }
  | { type: 'em'; text: string }
  | { type: 'strike'; text: string }
  | { type: 'wikilink'; raw: string; target: string; label: string }
  | { type: 'tag'; raw: string; tag: string };

export type KanbanBlock =
  | { type: 'paragraph'; tokens: KanbanInlineToken[] }
  | { type: 'heading'; level: number; tokens: KanbanInlineToken[] }
  | { type: 'list'; ordered: boolean; marker: string; tokens: KanbanInlineToken[] };

interface SpecialRange {
  start: number;
  end: number;
  token: KanbanInlineToken;
}

const EMPHASIS_PATTERN = /(`([^`\n]+)`|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|\*([^*\n]+)\*)/g;

function parseEmphasis(text: string): KanbanInlineToken[] {
  const tokens: KanbanInlineToken[] = [];
  let cursor = 0;
  EMPHASIS_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = EMPHASIS_PATTERN.exec(text)) !== null) {
    if (match.index > cursor) {
      tokens.push({ type: 'text', text: text.slice(cursor, match.index) });
    }
    if (match[2] !== undefined) {
      tokens.push({ type: 'code', text: match[2] });
    } else if (match[3] !== undefined) {
      tokens.push({ type: 'strong', text: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ type: 'strike', text: match[4] });
    } else if (match[5] !== undefined) {
      tokens.push({ type: 'em', text: match[5] });
    }
    cursor = match.index + match[0].length;
  }

  if (cursor < text.length) {
    tokens.push({ type: 'text', text: text.slice(cursor) });
  }
  return tokens;
}

function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** Converte texto inline (título ou descrição) em tokens seguros para renderização. */
export function parseKanbanInline(text: string): KanbanInlineToken[] {
  if (text.length === 0) {
    return [];
  }

  const wikilinks = extractWikilinks(text);
  const tags = extractTags(text);
  const specials: SpecialRange[] = [];

  for (const link of wikilinks) {
    const label = link.alias ?? (link.heading !== null ? `${link.target}#${link.heading}` : link.target);
    specials.push({
      start: link.start,
      end: link.end,
      token: { type: 'wikilink', raw: link.raw, target: link.target, label }
    });
  }
  for (const tag of tags) {
    const overlaps = wikilinks.some((link) =>
      rangesOverlap(tag.start, tag.end, link.start, link.end)
    );
    if (overlaps) {
      continue;
    }
    specials.push({
      start: tag.start,
      end: tag.end,
      token: { type: 'tag', raw: tag.raw, tag: tag.tag }
    });
  }
  specials.sort((a, b) => a.start - b.start || a.end - b.end);

  const tokens: KanbanInlineToken[] = [];
  let cursor = 0;
  for (const special of specials) {
    if (special.start < cursor) {
      continue;
    }
    if (special.start > cursor) {
      tokens.push(...parseEmphasis(text.slice(cursor, special.start)));
    }
    tokens.push(special.token);
    cursor = special.end;
  }
  if (cursor < text.length) {
    tokens.push(...parseEmphasis(text.slice(cursor)));
  }
  return tokens;
}

/** Markdown básico em blocos: parágrafos, títulos, listas e tarefas. */
export function parseKanbanBlocks(text: string): KanbanBlock[] {
  const normalized = text.replace(/\r\n/g, '\n');
  if (normalized.trim().length === 0) {
    return [];
  }

  const lines = normalized.split('\n');
  const blocks: KanbanBlock[] = [];
  let paragraphLines: string[] = [];

  const flushParagraph = (): void => {
    if (paragraphLines.length === 0) {
      return;
    }
    blocks.push({ type: 'paragraph', tokens: parseKanbanInline(paragraphLines.join('\n')) });
    paragraphLines = [];
  };

  for (const line of lines) {
    if (line.trim().length === 0) {
      flushParagraph();
      continue;
    }

    const heading = /^\s{0,3}(#{1,6})\s+(.*)$/.exec(line);
    if (heading !== null) {
      flushParagraph();
      blocks.push({
        type: 'heading',
        level: Math.min(heading[1]?.length ?? 1, 3),
        tokens: parseKanbanInline(heading[2] ?? '')
      });
      continue;
    }

    const task = /^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(line);
    if (task !== null) {
      flushParagraph();
      blocks.push({
        type: 'list',
        ordered: false,
        marker: task[1]?.toLowerCase() === 'x' ? '☑' : '☐',
        tokens: parseKanbanInline(task[2] ?? '')
      });
      continue;
    }

    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    if (bullet !== null) {
      flushParagraph();
      blocks.push({
        type: 'list',
        ordered: false,
        marker: '•',
        tokens: parseKanbanInline(bullet[1] ?? '')
      });
      continue;
    }

    const ordered = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
    if (ordered !== null) {
      flushParagraph();
      blocks.push({
        type: 'list',
        ordered: true,
        marker: `${ordered[1] ?? '1'}.`,
        tokens: parseKanbanInline(ordered[2] ?? '')
      });
      continue;
    }

    paragraphLines.push(line);
  }

  flushParagraph();
  return blocks;
}
