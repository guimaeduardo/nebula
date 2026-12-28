import { syntaxTree } from '@codemirror/language';
import {
  EditorSelection,
  type EditorState,
  type Transaction
} from '@codemirror/state';
import { EditorView, type Command } from '@codemirror/view';
import { normalizeTag } from '@nebula/shared';
import { triggerWikilinkCompletion } from './wikilinks';

type WrapMode = 'inner' | 'after' | 'url';

interface TypedResult {
  tr: Transaction;
  openCompletion?: boolean;
}

function isInsideCode(state: EditorState, pos: number): boolean {
  const tree = syntaxTree(state);
  let node: ReturnType<typeof tree.resolveInner> | null = tree.resolveInner(pos, -1);
  while (node !== null) {
    if (/Code/i.test(node.name)) {
      return true;
    }
    node = node.parent;
  }
  return false;
}

function wrapTransaction(
  state: EditorState,
  from: number,
  to: number,
  before: string,
  after: string,
  mode: WrapMode,
  userEvent = 'input.type'
): TypedResult {
  const selected = state.sliceDoc(from, to);
  const insert = `${before}${selected}${after}`;
  let selection: EditorSelection;

  if (mode === 'inner') {
    const start = from + before.length;
    selection = EditorSelection.single(start, start + selected.length);
  } else if (mode === 'url') {
    const urlStart = from + before.length + selected.length + 2;
    selection = EditorSelection.single(urlStart, urlStart + 3);
  } else {
    const end = from + insert.length;
    selection = EditorSelection.single(end);
  }

  return {
    tr: state.update({
      changes: { from, to, insert },
      selection,
      userEvent,
      scrollIntoView: true
    })
  };
}

function cursorMove(state: EditorState, pos: number): TypedResult {
  return {
    tr: state.update({
      selection: EditorSelection.cursor(pos),
      userEvent: 'input.type',
      scrollIntoView: true
    })
  };
}

function insertAtCursor(state: EditorState, pos: number, insert: string, cursor: number, userEvent = 'input.type'): TypedResult {
  return {
    tr: state.update({
      changes: { from: pos, to: pos, insert },
      selection: EditorSelection.cursor(cursor),
      userEvent,
      scrollIntoView: true
    })
  };
}

function canAutoPair(state: EditorState, pos: number): boolean {
  const prev = pos > 0 ? state.sliceDoc(pos - 1, pos) : '';
  const next = pos < state.doc.length ? state.sliceDoc(pos, pos + 1) : '';

  if (next.length > 0 && !/[\s.,;:!?)\]}]/.test(next)) {
    return false;
  }
  // Evita transformar "2 * 3" num par de ênfase.
  if (next.length > 0 && /\s/.test(next) && (prev.length === 0 || /\s/.test(prev))) {
    return false;
  }
  return true;
}

function tryConvertMarkdownLinkToWikilink(
  state: EditorState,
  from: number,
  to: number
): TypedResult | null {
  if (state.sliceDoc(from, to) !== 'url') {
    return null;
  }
  if (state.sliceDoc(Math.max(0, from - 2), from) !== '](') {
    return null;
  }
  if (state.sliceDoc(to, to + 1) !== ')') {
    return null;
  }

  const line = state.doc.lineAt(from);
  const prefix = state.sliceDoc(line.from, from - 2);
  const open = prefix.lastIndexOf('[');
  if (open === -1) {
    return null;
  }

  const inner = prefix.slice(open + 1);
  if (inner.length === 0 || /[[\]\n]/.test(inner)) {
    return null;
  }

  const linkStart = line.from + open;
  const linkEnd = to + 1;
  const insert = `[[${inner}]]`;
  return {
    tr: state.update({
      changes: { from: linkStart, to: linkEnd, insert },
      selection: EditorSelection.cursor(linkStart + insert.length),
      userEvent: 'input.type',
      scrollIntoView: true
    })
  };
}

function handleTypedCharacter(
  state: EditorState,
  from: number,
  to: number,
  ch: string
): TypedResult | null {
  const hasSelection = from !== to;
  const insideCode = isInsideCode(state, from);

  if (hasSelection) {
    if (insideCode) {
      return null;
    }
    if (ch === '*') {
      return wrapTransaction(state, from, to, '*', '*', 'inner');
    }
    if (ch === '`') {
      return wrapTransaction(state, from, to, '`', '`', 'after');
    }
    if (ch === '~') {
      return wrapTransaction(state, from, to, '~~', '~~', 'after');
    }
    if (ch === '"') {
      return wrapTransaction(state, from, to, '"', '"', 'after');
    }
    if (ch === '[') {
      return (
        tryConvertMarkdownLinkToWikilink(state, from, to) ??
        wrapTransaction(state, from, to, '[', '](url)', 'url')
      );
    }
    return null;
  }

  const pos = from;
  const next1 = pos < state.doc.length ? state.sliceDoc(pos, pos + 1) : '';
  const next2 = pos + 1 < state.doc.length ? state.sliceDoc(pos, pos + 2) : '';

  if (ch === '`') {
    if (next1 === '`') {
      return cursorMove(state, pos + 1);
    }
    if (insideCode || !canAutoPair(state, pos)) {
      return null;
    }
    return insertAtCursor(state, pos, '``', pos + 1);
  }

  if (insideCode) {
    return null;
  }

  if (ch === '*' || ch === '~') {
    const pair = ch === '*' ? '**' : '~~';
    const prev1 = pos > 0 ? state.sliceDoc(pos - 1, pos) : '';
    const prev2 = pos > 1 ? state.sliceDoc(pos - 2, pos - 1) : '';

    // Fechar um par já aberto: o cursor avança sobre os dois delimitadores.
    if (next2 === pair) {
      return cursorMove(state, pos + 2);
    }
    if (next1 === ch) {
      return cursorMove(state, pos + 1);
    }
    // O primeiro delimitador foi inserido literalmente. Ao digitar o segundo
    // imediatamente depois, completa o par e coloca o cursor no centro.
    if (prev1 === ch && prev2 !== ch && canAutoPair(state, pos)) {
      return insertAtCursor(state, pos, ch.repeat(3), pos + 1);
    }
    return null;
  }

  if (ch === '"') {
    if (next1 === '"') {
      return cursorMove(state, pos + 1);
    }
    if (canAutoPair(state, pos)) {
      return insertAtCursor(state, pos, '""', pos + 1);
    }
    return null;
  }

  if (ch === '[') {
    const prev = pos > 0 ? state.sliceDoc(pos - 1, pos) : '';
    if (prev === '[' && next1 !== ']') {
      // O primeiro "[" já está no documento; o segundo cria "[[]]" com o cursor dentro.
      const result = insertAtCursor(state, pos, '[]]', pos + 1);
      return { ...result, openCompletion: true };
    }
  }

  return null;
}

/** Regras de digitação: pares automáticos, envolvimento de seleção e [[...]]. */
export const editingRules = EditorView.inputHandler.of((view, from, to, text) => {
  if (text.length !== 1) {
    return false;
  }
  const result = handleTypedCharacter(view.state, from, to, text);
  if (result === null) {
    return false;
  }
  view.dispatch(result.tr);
  if (result.openCompletion === true) {
    triggerWikilinkCompletion(view);
  }
  return true;
});

function parseBullet(lineText: string):
  | { kind: 'task' | 'bullet'; prefixLength: number; content: string; nextPrefix: string }
  | null {
  const bullet = /^([ \t]*)([-+*])([ \t]+)(.*)$/.exec(lineText);
  if (bullet === null) {
    return null;
  }

  const indent = bullet[1] ?? '';
  const marker = bullet[2] ?? '';
  const gap = bullet[3] ?? '';
  const rest = bullet[4] ?? '';
  const task = /^(\[[ xX]\])([ \t]+)(.*)$/.exec(rest);

  if (task !== null) {
    const taskGap = task[2] ?? '';
    const content = task[3] ?? '';
    return {
      kind: 'task',
      prefixLength: lineText.length - content.length,
      content,
      nextPrefix: `${indent}${marker}${gap}[ ]${taskGap}`
    };
  }

  return {
    kind: 'bullet',
    prefixLength: lineText.length - rest.length,
    content: rest,
    nextPrefix: `${indent}${marker}${gap}`
  };
}

function parseOrdered(lineText: string):
  | { prefixLength: number; content: string; nextPrefix: string }
  | null {
  const ordered = /^([ \t]*)(\d+)([.)])([ \t]+)(.*)$/.exec(lineText);
  if (ordered === null) {
    return null;
  }

  const value = Number.parseInt(ordered[2] ?? '1', 10);
  return {
    prefixLength: lineText.length - (ordered[5] ?? '').length,
    content: ordered[5] ?? '',
    nextPrefix: `${ordered[1] ?? ''}${Number.isFinite(value) ? value + 1 : 1}${ordered[3] ?? '.'}${ordered[4] ?? ' '}`
  };
}

/** Enter em listas: continua o marcador ou encerra a lista quando o item está vazio. */
export const continueList: Command = (view) => {
  const state = view.state;
  const selection = state.selection.main;
  if (!selection.empty || isInsideCode(state, selection.head)) {
    return false;
  }

  const line = state.doc.lineAt(selection.head);
  const parsed = parseBullet(line.text) ?? parseOrdered(line.text);
  if (parsed === null) {
    return false;
  }

  if (parsed.content.trim().length === 0) {
    view.dispatch({
      changes: { from: line.from, to: line.to, insert: '' },
      selection: EditorSelection.cursor(line.from),
      userEvent: 'delete',
      scrollIntoView: true
    });
    return true;
  }

  const contentStart = line.from + parsed.prefixLength;
  const insertPos = Math.max(selection.head, contentStart);
  const insert = `\n${parsed.nextPrefix}`;
  view.dispatch({
    changes: { from: insertPos, to: insertPos, insert },
    selection: EditorSelection.cursor(insertPos + insert.length),
    userEvent: 'input',
    scrollIntoView: true
  });
  return true;
};

/** Backspace entre um par vazio remove os dois delimitadores. */
export const deletePairBackward: Command = (view) => {
  const state = view.state;
  const selection = state.selection.main;
  if (!selection.empty) {
    return false;
  }

  const pos = selection.head;
  const before2 = state.sliceDoc(Math.max(0, pos - 2), pos);
  const after2 = state.sliceDoc(pos, Math.min(state.doc.length, pos + 2));
  const before1 = state.sliceDoc(Math.max(0, pos - 1), pos);
  const after1 = state.sliceDoc(pos, Math.min(state.doc.length, pos + 1));
  const before3Char = state.sliceDoc(Math.max(0, pos - 3), Math.max(0, pos - 2));

  let removeFrom = -1;
  let removeTo = -1;

  if (before2 === '**' && after2 === '**') {
    removeFrom = pos - 2;
    removeTo = pos + 2;
  } else if (before2 === '~~' && after2 === '~~') {
    removeFrom = pos - 2;
    removeTo = pos + 2;
  } else if (before2 === '``' && before3Char !== '`') {
    // Par vazio de crases cujo fechamento foi saltado: apaga o par inteiro.
    removeFrom = pos - 2;
    removeTo = pos;
  } else if (before2 === '""' && before3Char !== '"') {
    removeFrom = pos - 2;
    removeTo = pos;
  } else if (before1 === '*' && after1 === '*') {
    removeFrom = pos - 1;
    removeTo = pos + 1;
  } else if (before1 === '`' && after1 === '`') {
    removeFrom = pos - 1;
    removeTo = pos + 1;
  } else if (before1 === '"' && after1 === '"') {
    removeFrom = pos - 1;
    removeTo = pos + 1;
  }

  if (removeFrom < 0) {
    return false;
  }

  view.dispatch({
    changes: { from: removeFrom, to: removeTo, insert: '' },
    selection: EditorSelection.cursor(removeFrom),
    userEvent: 'delete',
    scrollIntoView: true
  });
  return true;
};

/** Texto selecionado que pode ser usado como alvo de um wikilink de linha única. */
export function wikilinkTargetFromSelection(text: string): string | null {
  if (/[\r\n]/.test(text)) {
    return null;
  }
  const target = text
    .replace(/[[\]|#\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return target.length > 0 ? target : null;
}

/** Tag canônica derivada da seleção, ou null quando o texto não forma uma tag. */
export function tagFromSelection(text: string): string | null {
  if (/[\r\n]/.test(text)) {
    return null;
  }
  return normalizeTag(text);
}

function replaceSelected(view: EditorView, insert: string, userEvent: string): boolean {
  const selection = view.state.selection.main;
  if (selection.empty) {
    return false;
  }
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert },
    selection: EditorSelection.cursor(selection.from + insert.length),
    userEvent,
    scrollIntoView: true
  });
  return true;
}

export const formatBold: Command = (view) => {
  const selection = view.state.selection.main;
  if (selection.empty) {
    return false;
  }
  view.dispatch(wrapTransaction(view.state, selection.from, selection.to, '**', '**', 'inner', 'input.format').tr);
  return true;
};

export const formatItalic: Command = (view) => {
  const selection = view.state.selection.main;
  if (selection.empty) {
    return false;
  }
  view.dispatch(wrapTransaction(view.state, selection.from, selection.to, '*', '*', 'inner', 'input.format').tr);
  return true;
};

export type HeadingLevel = 1 | 2 | 3;

interface HeadingLineEdit {
  /** Quantos caracteres do início da linha são substituídos. */
  prefixLength: number;
  prefix: string;
}

const HEADING_LINE = /^( {0,3})(#{1,6})(?:([ \t]+)(.*))?$/;

/**
 * Calcula a edição de título de uma linha: adiciona o prefixo, substitui um
 * nível diferente ou remove o prefixo quando o nível já é o escolhido.
 */
export function headingEditForLine(lineText: string, level: HeadingLevel): HeadingLineEdit {
  const marker = `${'#'.repeat(level)} `;
  const match = HEADING_LINE.exec(lineText);
  if (match === null) {
    return { prefixLength: 0, prefix: marker };
  }

  const indent = match[1] ?? '';
  const hashes = match[2] ?? '';
  const gap = match[3] ?? '';
  const prefixLength = indent.length + hashes.length + gap.length;

  if (hashes.length === level) {
    return { prefixLength, prefix: indent };
  }
  return { prefixLength, prefix: `${indent}${marker}` };
}

/** Aplica H1, H2 ou H3 às linhas tocadas pela seleção, com toggle por linha. */
export function formatHeading(level: HeadingLevel): Command {
  return (view) => {
    const state = view.state;
    const selection = state.selection.main;
    if (selection.empty) {
      return false;
    }

    const startLine = state.doc.lineAt(selection.from).number;
    const endLine = state.doc.lineAt(selection.to - 1).number;
    const changes: Array<{ from: number; to: number; insert: string }> = [];

    for (let lineNumber = startLine; lineNumber <= endLine; lineNumber += 1) {
      const line = state.doc.line(lineNumber);
      const edit = headingEditForLine(line.text, level);
      changes.push({
        from: line.from,
        to: line.from + edit.prefixLength,
        insert: edit.prefix
      });
    }

    if (changes.length === 0) {
      return false;
    }
    view.dispatch({
      changes,
      userEvent: 'input.format',
      scrollIntoView: true
    });
    return true;
  };
}

export const formatWikilink: Command = (view) => {
  const selection = view.state.selection.main;
  if (selection.empty) {
    return false;
  }
  const target = wikilinkTargetFromSelection(view.state.sliceDoc(selection.from, selection.to));
  if (target === null) {
    return false;
  }
  return replaceSelected(view, `[[${target}]]`, 'input.format');
};

export { formatExternalLink } from './externalLinkEditing';

export const formatTag: Command = (view) => {
  const selection = view.state.selection.main;
  if (selection.empty) {
    return false;
  }
  const tag = tagFromSelection(view.state.sliceDoc(selection.from, selection.to));
  if (tag === null) {
    return false;
  }
  return replaceSelected(view, `#${tag}`, 'input.format');
};
