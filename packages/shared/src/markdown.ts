import { extractTags, extractWikilinks } from './content';

export type MarkdownInlineToken =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'strong'; text: string }
  | { type: 'em'; text: string }
  | { type: 'wikilink'; raw: string; target: string; label: string }
  | { type: 'tag'; raw: string; tag: string };

export type MarkdownBlock =
  | { type: 'paragraph'; tokens: MarkdownInlineToken[] }
  | { type: 'heading'; level: 1 | 2 | 3; tokens: MarkdownInlineToken[] }
  | { type: 'list'; marker: string; tokens: MarkdownInlineToken[] };

interface SpecialRange {
  start: number;
  end: number;
  token: MarkdownInlineToken;
}

const EMPHASIS_PATTERN = /(`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*)/g;

function parseEmphasis(text: string): MarkdownInlineToken[] {
  const tokens: MarkdownInlineToken[] = [];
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
      tokens.push({ type: 'em', text: match[4] });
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

/**
 * Converte texto inline em tokens seguros para renderização: texto puro,
 * ênfase básica, código inline, wikilinks e tags. Não produz HTML.
 */
export function parseInlineMarkdown(text: string): MarkdownInlineToken[] {
  if (text.length === 0) {
    return [];
  }

  const wikilinks = extractWikilinks(text);
  const tags = extractTags(text);
  const specials: SpecialRange[] = [];

  for (const link of wikilinks) {
    const label =
      link.alias ?? (link.heading !== null ? `${link.target}#${link.heading}` : link.target);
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

  const tokens: MarkdownInlineToken[] = [];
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

/**
 * Markdown leve em blocos: parágrafos, títulos até nível 3 e listas com
 * marcadores `-` ou `*`. Cada linha de lista é renderizada como um item.
 */
export function parseBlockMarkdown(text: string): MarkdownBlock[] {
  const normalized = text.replace(/\r\n?/g, '\n');
  if (normalized.trim().length === 0) {
    return [];
  }

  const blocks: MarkdownBlock[] = [];
  let paragraphLines: string[] = [];

  const flushParagraph = (): void => {
    if (paragraphLines.length === 0) {
      return;
    }
    blocks.push({ type: 'paragraph', tokens: parseInlineMarkdown(paragraphLines.join('\n')) });
    paragraphLines = [];
  };

  for (const line of normalized.split('\n')) {
    if (line.trim().length === 0) {
      flushParagraph();
      continue;
    }

    const heading = /^ {0,3}(#{1,6})[ \t]+(.*)$/.exec(line);
    if (heading !== null) {
      flushParagraph();
      const level = Math.min(heading[1]?.length ?? 1, 3) as 1 | 2 | 3;
      blocks.push({
        type: 'heading',
        level,
        tokens: parseInlineMarkdown(heading[2] ?? '')
      });
      continue;
    }

    const bullet = /^ {0,3}[-*][ \t]+(.*)$/.exec(line);
    if (bullet !== null) {
      flushParagraph();
      blocks.push({
        type: 'list',
        marker: '•',
        tokens: parseInlineMarkdown(bullet[1] ?? '')
      });
      continue;
    }

    paragraphLines.push(line);
  }

  flushParagraph();
  return blocks;
}
