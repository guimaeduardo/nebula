import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { i18n } from '#lib/i18n/i18n.svelte.ts';
import type { EditorState, Range } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate
} from '@codemirror/view';

const HEADING_CLASSES: Record<string, string> = {
  ATXHeading1: 'cm-nb-h1',
  ATXHeading2: 'cm-nb-h2',
  ATXHeading3: 'cm-nb-h3',
  ATXHeading4: 'cm-nb-h4',
  ATXHeading5: 'cm-nb-h5',
  ATXHeading6: 'cm-nb-h6'
};

const STYLE_CLASSES: Record<string, string> = {
  StrongEmphasis: 'cm-nb-strong',
  Emphasis: 'cm-nb-em',
  Strikethrough: 'cm-nb-strike',
  InlineCode: 'cm-nb-code'
};

interface SyntaxEntry {
  name: string;
  from: number;
  to: number;
  parent: string | null;
}

interface InlineSpan {
  from: number;
  to: number;
  className: string;
}

interface TaskLineState {
  checked: boolean;
  rendered: boolean;
}

/** Linhas tocadas pela seleção; só há linha ativa com o editor focado. */
export function getActiveLineNumbers(state: EditorState, hasFocus: boolean): Set<number> {
  const active = new Set<number>();
  if (!hasFocus) {
    return active;
  }

  for (const range of state.selection.ranges) {
    const start = state.doc.lineAt(range.from).number;
    const endPos = range.to > range.from ? range.to - 1 : range.to;
    const end = state.doc.lineAt(endPos).number;
    for (let line = start; line <= end; line += 1) {
      active.add(line);
    }
  }

  return active;
}

/**
 * Indica se o cursor ou algum intervalo de seleção está dentro ou encostado
 * ao intervalo indicado (incluindo os limites). Sem foco não há toque.
 */
export function selectionTouchesRange(
  state: EditorState,
  hasFocus: boolean,
  from: number,
  to: number
): boolean {
  if (!hasFocus) {
    return false;
  }
  return state.selection.ranges.some((range) => range.from <= to && range.to >= from);
}

class BulletWidget extends WidgetType {
  eq(other: WidgetType): boolean {
    return other instanceof BulletWidget;
  }

  toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = 'cm-nb-bullet';
    span.textContent = '•';
    span.setAttribute('aria-hidden', 'true');
    return span;
  }

  ignoreEvent(): boolean {
    return false;
  }
}

function toggleTaskMarker(
  view: EditorView,
  from: number,
  to: number,
  checked: boolean
): void {
  const state = view.state;
  if (from < 0 || to > state.doc.length || to - from < 3) {
    return;
  }

  const marker = state.doc.sliceString(from, to);
  if (!/^\[[ xX]\]$/.test(marker) || /[xX]/.test(marker) !== checked) {
    return;
  }

  // Substitui apenas o caractere interno de "[ ]"/"[x]" para preservar a seleção.
  view.dispatch({
    changes: { from: from + 1, to: from + 2, insert: checked ? ' ' : 'x' },
    userEvent: 'input.toggle'
  });
}

class CheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly from: number,
    readonly to: number
  ) {
    super();
  }

  eq(other: WidgetType): boolean {
    return (
      other instanceof CheckboxWidget &&
      other.checked === this.checked &&
      other.from === this.from &&
      other.to === this.to
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `cm-nb-checkbox${this.checked ? ' cm-nb-checkbox--checked' : ''}`;
    button.setAttribute('role', 'checkbox');
    button.setAttribute('aria-checked', String(this.checked));
    const label = this.checked
      ? i18n.catalog.notes.checkboxReopen
      : i18n.catalog.notes.checkboxComplete;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.textContent = this.checked ? '✓' : '';

    // Impede que o clique mova o cursor ou altere a seleção existente no editor.
    button.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleTaskMarker(view, this.from, this.to, this.checked);
    });

    return button;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

const bulletWidget = new BulletWidget();

function collectSyntaxEntries(
  view: EditorView,
  visible: { from: number; to: number }
): SyntaxEntry[] {
  const state = view.state;
  const upto = Math.min(state.doc.length, visible.to + 2000);
  const tree = ensureSyntaxTree(state, upto, 50) ?? syntaxTree(state);
  const entries: SyntaxEntry[] = [];
  const stack: string[] = [];

  tree.iterate({
    from: visible.from,
    to: visible.to,
    enter(node) {
      entries.push({
        name: node.name,
        from: node.from,
        to: node.to,
        parent: stack[stack.length - 1] ?? null
      });
      stack.push(node.name);
    },
    leave() {
      stack.pop();
    }
  });

  return entries;
}

function findInnermostSpan(
  spans: readonly InlineSpan[],
  from: number,
  to: number
): InlineSpan | null {
  let best: InlineSpan | null = null;
  let bestLength = Number.POSITIVE_INFINITY;

  for (const span of spans) {
    if (span.from <= from && to <= span.to) {
      const length = span.to - span.from;
      if (length < bestLength) {
        best = span;
        bestLength = length;
      }
    }
  }

  return best;
}

function buildDecorations(view: EditorView): DecorationSet {
  const state = view.state;
  const doc = state.doc;
  const activeLines = getActiveLineNumbers(state, view.hasFocus);
  const visibleRanges = view.visibleRanges;
  const inVisible = (from: number, to: number): boolean =>
    visibleRanges.some((range) => from <= range.to && to >= range.from);

  const entries: SyntaxEntry[] = [];
  for (const range of visibleRanges) {
    entries.push(...collectSyntaxEntries(view, range));
  }

  const lineClasses = new Map<number, Set<string>>();
  const addLineClass = (lineFrom: number, className: string): void => {
    const existing = lineClasses.get(lineFrom);
    if (existing) {
      existing.add(className);
    } else {
      lineClasses.set(lineFrom, new Set([className]));
    }
  };

  // Spans inline concluídos: **...**, *...*, ~~...~~ e `...`.
  const spans: InlineSpan[] = [];
  const seenSpans = new Set<string>();
  for (const entry of entries) {
    const className = STYLE_CLASSES[entry.name];
    if (className === undefined) {
      continue;
    }
    const key = `${entry.from}:${entry.to}:${className}`;
    if (seenSpans.has(key)) {
      continue;
    }
    seenSpans.add(key);
    spans.push({ from: entry.from, to: entry.to, className });
  }

  // O checkbox só é substituído por widget quando a seleção não está no prefixo
  // da tarefa; assim continua clicável mesmo com a linha em edição.
  const taskLines = new Map<number, TaskLineState>();
  for (const entry of entries) {
    if (entry.name !== 'TaskMarker') {
      continue;
    }
    const line = doc.lineAt(entry.from);
    taskLines.set(line.from, {
      checked: /[xX]/.test(doc.sliceString(entry.from, entry.to)),
      rendered: !selectionTouchesRange(state, view.hasFocus, line.from, entry.to)
    });
  }

  const lineDecorations: Range<Decoration>[] = [];
  const marks: Range<Decoration>[] = [];
  const replacements: Range<Decoration>[] = [];

  // O estilo do span é mantido sempre; apenas os delimitadores são ocultados.
  for (const span of spans) {
    marks.push(Decoration.mark({ class: span.className }).range(span.from, span.to));
  }

  const addReplacement = (entry: SyntaxEntry, decoration: Decoration): void => {
    if (entry.to > entry.from) {
      replacements.push(decoration.range(entry.from, entry.to));
    }
  };

  const canHideSpanMarkers = (span: InlineSpan | null, from: number, to: number): boolean =>
    span !== null &&
    inVisible(from, to) &&
    !selectionTouchesRange(state, view.hasFocus, span.from, span.to);

  for (const entry of entries) {
    const { name, from, to, parent } = entry;
    if (to <= from) {
      continue;
    }

    const headingClass = HEADING_CLASSES[name];
    if (headingClass !== undefined) {
      const line = doc.lineAt(from);
      if (!activeLines.has(line.number)) {
        addLineClass(line.from, headingClass);
      }
      continue;
    }

    if (STYLE_CLASSES[name] !== undefined) {
      continue;
    }

    if (name === 'FencedCode') {
      marks.push(Decoration.mark({ class: 'cm-nb-codeblock' }).range(from, to));
      const firstLine = doc.lineAt(from);
      const lastLine = doc.lineAt(Math.max(from, to - 1));
      if (
        firstLine.number !== lastLine.number &&
        !activeLines.has(firstLine.number) &&
        inVisible(firstLine.from, firstLine.to)
      ) {
        replacements.push(Decoration.replace({}).range(firstLine.from, firstLine.to));
      }
      if (
        lastLine.number !== firstLine.number &&
        !activeLines.has(lastLine.number) &&
        inVisible(lastLine.from, lastLine.to)
      ) {
        replacements.push(Decoration.replace({}).range(lastLine.from, lastLine.to));
      }
      continue;
    }

    if (name === 'HeaderMark') {
      const line = doc.lineAt(from);
      if (!activeLines.has(line.number)) {
        let end = to;
        if (end < line.to && /[ \t]/.test(doc.sliceString(end, end + 1))) {
          end += 1;
        }
        if (end > from) {
          replacements.push(Decoration.replace({}).range(from, end));
        }
      }
      continue;
    }

    if (name === 'EmphasisMark' || name === 'StrikethroughMark') {
      const span = findInnermostSpan(spans, from, to);
      if (canHideSpanMarkers(span, from, to)) {
        addReplacement(entry, Decoration.replace({}));
      }
      continue;
    }

    if (name === 'CodeMark') {
      if (parent === 'InlineCode') {
        const span = findInnermostSpan(spans, from, to);
        if (canHideSpanMarkers(span, from, to)) {
          addReplacement(entry, Decoration.replace({}));
        }
      }
      continue;
    }

    if (name === 'TaskMarker') {
      const line = doc.lineAt(from);
      const task = taskLines.get(line.from);
      if (task === undefined || !task.rendered) {
        continue;
      }
      addReplacement(
        entry,
        Decoration.replace({ widget: new CheckboxWidget(task.checked, from, to) })
      );
      addLineClass(line.from, 'cm-nb-task');
      if (task.checked) {
        addLineClass(line.from, 'cm-nb-task-done');
      }
      continue;
    }

    if (name === 'ListMark') {
      const line = doc.lineAt(from);
      const task = taskLines.get(line.from);

      if (task !== undefined) {
        if (!task.rendered) {
          continue;
        }
        let end = to;
        if (end < line.to && /[ \t]/.test(doc.sliceString(end, end + 1))) {
          end += 1;
        }
        replacements.push(Decoration.replace({}).range(from, end));
        continue;
      }

      if (activeLines.has(line.number)) {
        continue;
      }

      const marker = doc.sliceString(from, to);
      if (/^[*+-]$/.test(marker)) {
        addReplacement(entry, Decoration.replace({ widget: bulletWidget }));
      } else {
        marks.push(Decoration.mark({ class: 'cm-nb-listmark' }).range(from, to));
      }
    }
  }

  // Substituições não podem sobrepor-se; em caso de conflito, a primeira vence.
  const acceptedReplacements: Range<Decoration>[] = [];
  const sortedReplacements = [...replacements].sort(
    (a, b) => a.from - b.from || b.to - a.to
  );
  let lastEnd = -1;
  for (const decoration of sortedReplacements) {
    if (decoration.from >= lastEnd) {
      acceptedReplacements.push(decoration);
      lastEnd = decoration.to;
    }
  }

  for (const [lineFrom, classes] of lineClasses) {
    lineDecorations.push(
      Decoration.line({ class: [...classes].join(' ') }).range(lineFrom)
    );
  }

  return Decoration.set([...lineDecorations, ...marks, ...acceptedReplacements], true);
}

const livePreviewPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = buildDecorations(view);
    }

    update(update: ViewUpdate): void {
      if (
        update.docChanged ||
        update.selectionSet ||
        update.focusChanged ||
        update.viewportChanged
      ) {
        this.decorations = buildDecorations(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations }
);

export const livePreview = livePreviewPlugin;
