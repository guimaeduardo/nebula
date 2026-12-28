import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import type { EditorState, Range } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate
} from '@codemirror/view';
import { normalizeExternalHttpUrl } from '#lib/desktop/externalLinks.ts';
import { selectionTouchesRange } from './selection';

export interface ExternalLinkOptions {
  onOpenExternal: (url: string) => void;
}

export interface ExternalLinkRange {
  from: number;
  to: number;
  labelFrom: number;
  labelTo: number;
  label: string;
  url: string;
}

/**
 * Encontra links Markdown inline `[rótulo](http(s)://…)` na árvore sintática.
 * Links de referência, autolinks e esquemas não HTTP(S) são ignorados.
 */
export function findExternalLinks(
  state: EditorState,
  from = 0,
  to = state.doc.length
): ExternalLinkRange[] {
  const upto = Math.min(state.doc.length, to + 2000);
  const tree = ensureSyntaxTree(state, upto, 50) ?? syntaxTree(state);
  const ranges: ExternalLinkRange[] = [];
  const seen = new Set<string>();

  tree.iterate({
    from,
    to,
    enter(node) {
      if (node.name !== 'Link') {
        return;
      }

      const syntaxNode = node.node;
      const urlNode = syntaxNode.getChild('URL');
      if (urlNode === null) {
        return;
      }
      const url = normalizeExternalHttpUrl(state.sliceDoc(urlNode.from, urlNode.to));
      if (url === null) {
        return;
      }

      const marks = syntaxNode.getChildren('LinkMark');
      const openMark = marks.find((mark) => mark.from === syntaxNode.from);
      const closeMark = [...marks]
        .reverse()
        .find(
          (mark) =>
            mark.from >= (openMark?.to ?? syntaxNode.from) &&
            mark.from < urlNode.from &&
            state.sliceDoc(mark.from, mark.to) === ']'
        );
      if (openMark === undefined || closeMark === undefined) {
        return;
      }

      const labelFrom = openMark.to;
      const labelTo = closeMark.from;
      if (labelTo <= labelFrom) {
        return;
      }

      const key = `${syntaxNode.from}:${syntaxNode.to}`;
      if (seen.has(key)) {
        return;
      }
      seen.add(key);
      ranges.push({
        from: syntaxNode.from,
        to: syntaxNode.to,
        labelFrom,
        labelTo,
        label: state.sliceDoc(labelFrom, labelTo),
        url
      });
    }
  });

  return ranges;
}

export function findExternalLinkAt(state: EditorState, pos: number): ExternalLinkRange | null {
  return findExternalLinks(state).find((link) => pos >= link.from && pos <= link.to) ?? null;
}

function buildExternalLinkDecorations(view: EditorView): DecorationSet {
  const state = view.state;
  const marks: Range<Decoration>[] = [];
  const replacements: Range<Decoration>[] = [];
  const seen = new Set<string>();
  const visibleRanges = view.visibleRanges;

  for (const visible of visibleRanges) {
    for (const link of findExternalLinks(state, visible.from, visible.to)) {
      const key = `${link.from}:${link.to}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);

      if (selectionTouchesRange(state, view.hasFocus, link.from, link.to)) {
        marks.push(
          Decoration.mark({
            class: 'cm-nb-external-link-source',
            attributes: { 'data-nb-external-url': link.url }
          }).range(link.from, link.to)
        );
        continue;
      }

      marks.push(
        Decoration.mark({
          class: 'cm-nb-external-link',
          attributes: {
            'data-nb-external-url': link.url,
            'data-nb-external-rendered': 'true'
          }
        }).range(link.labelFrom, link.labelTo)
      );
      if (link.labelFrom > link.from) {
        replacements.push(Decoration.replace({}).range(link.from, link.labelFrom));
      }
      if (link.to > link.labelTo) {
        replacements.push(Decoration.replace({}).range(link.labelTo, link.to));
      }
    }
  }

  replacements.sort((a, b) => a.from - b.from || a.to - b.to);
  return Decoration.set([...marks, ...replacements], true);
}

const externalLinkDecorationPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = buildExternalLinkDecorations(view);
    }

    update(update: ViewUpdate): void {
      if (
        update.docChanged ||
        update.selectionSet ||
        update.focusChanged ||
        update.viewportChanged
      ) {
        this.decorations = buildExternalLinkDecorations(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations }
);

const externalLinkMouseHandler = (options: ExternalLinkOptions) =>
  EditorView.domEventHandlers({
    mousedown(event, view) {
      if (event.button !== 0) {
        return false;
      }

      const linkElement =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(
              '.cm-nb-external-link, .cm-nb-external-link-source'
            )
          : null;
      if (linkElement !== null) {
        const url = linkElement.dataset.nbExternalUrl;
        if (url === undefined) {
          return false;
        }
        // Na linha ativa (sintaxe revelada), Ctrl/Cmd+clique abre; clique simples edita.
        if (
          linkElement.classList.contains('cm-nb-external-link-source') &&
          !(event.ctrlKey || event.metaKey)
        ) {
          return false;
        }
        event.preventDefault();
        options.onOpenExternal(url);
        return true;
      }

      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (pos === null) {
        return false;
      }
      const link = findExternalLinkAt(view.state, pos);
      if (link === null) {
        return false;
      }
      const revealed = selectionTouchesRange(
        view.state,
        view.hasFocus,
        link.from,
        link.to
      );
      if (revealed && !(event.ctrlKey || event.metaKey)) {
        return false;
      }
      event.preventDefault();
      options.onOpenExternal(link.url);
      return true;
    }
  });

export function externalLinks(options: ExternalLinkOptions) {
  return [externalLinkDecorationPlugin, externalLinkMouseHandler(options)];
}
