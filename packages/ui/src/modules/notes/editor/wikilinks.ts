import { startCompletion } from '@codemirror/autocomplete';
import type { IndexedFile } from '@nebula/core-indexer';
import { parseContent, type ParsedContent, type WikilinkOccurrence } from '@nebula/shared';
import type { EditorState, Extension, Text } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate
} from '@codemirror/view';
import { i18n } from '#lib/i18n/i18n.svelte.ts';
import { selectionTouchesRange } from './livePreview';

export interface WikilinkOptions {
  getFiles: () => readonly IndexedFile[];
  getCurrentPath: () => string | null;
  onOpenWikilink: (target: string) => void;
}

class WikilinkWidget extends WidgetType {
  constructor(
    readonly target: string,
    readonly label: string,
    readonly start: number,
    readonly end: number
  ) {
    super();
  }

  eq(other: WidgetType): boolean {
    return (
      other instanceof WikilinkWidget &&
      other.target === this.target &&
      other.label === this.label &&
      other.start === this.start &&
      other.end === this.end
    );
  }

  toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = 'cm-nb-wikilink';
    span.textContent = this.label;
    span.dataset.nbLinkTarget = this.target;
    span.dataset.nbLinkStart = String(this.start);
    span.dataset.nbLinkEnd = String(this.end);
    span.setAttribute('role', 'link');
    span.title = i18n.catalog.notes.openWikilinkTitle(this.target);
    return span;
  }

  ignoreEvent(): boolean {
    // O handler de mousedown da extensão abre o link e previne o cursor.
    return false;
  }
}

class ParsedCache {
  private doc: Text | null = null;
  private parsed: ParsedContent = { wikilinks: [], tags: [] };

  get(state: EditorState): ParsedContent {
    if (this.doc !== state.doc) {
      this.doc = state.doc;
      this.parsed = parseContent(state.doc.toString());
    }
    return this.parsed;
  }
}

function buildWikilinkDecorations(view: EditorView, cache: ParsedCache): DecorationSet {
  const state = view.state;
  const parsed = cache.get(state);
  const visibleRanges = view.visibleRanges;
  const inVisible = (from: number, to: number): boolean =>
    visibleRanges.some((range) => from <= range.to && to >= range.from);

  const decorations = [];

  for (const link of parsed.wikilinks) {
    if (!inVisible(link.start, link.end)) {
      continue;
    }
    if (selectionTouchesRange(state, view.hasFocus, link.start, link.end)) {
      decorations.push(
        Decoration.mark({ class: 'cm-nb-wikilink-source' }).range(link.start, link.end)
      );
    } else {
      const label = link.alias ?? link.target;
      decorations.push(
        Decoration.replace({
          widget: new WikilinkWidget(link.target, label, link.start, link.end)
        }).range(link.start, link.end)
      );
    }
  }

  for (const tag of parsed.tags) {
    if (!inVisible(tag.start, tag.end)) {
      continue;
    }
    const insideLink = parsed.wikilinks.some(
      (link) => link.start <= tag.start && tag.end <= link.end
    );
    if (insideLink) {
      continue;
    }
    decorations.push(Decoration.mark({ class: 'cm-nb-tag' }).range(tag.start, tag.end));
  }

  return Decoration.set(decorations, true);
}

const wikilinkDecorationPlugin = (options: WikilinkOptions) => {
  const cache = new ParsedCache();

  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildWikilinkDecorations(view, cache);
      }

      update(update: ViewUpdate): void {
        if (
          update.docChanged ||
          update.selectionSet ||
          update.focusChanged ||
          update.viewportChanged
        ) {
          this.decorations = buildWikilinkDecorations(update.view, cache);
        }
      }
    },
    { decorations: (plugin) => plugin.decorations }
  );
};

/** Abre o autocomplete depois que `[[` acabou de ser inserido. */
export function triggerWikilinkCompletion(view: EditorView): void {
  startCompletion(view);
}

export function findWikilinkAt(state: EditorState, pos: number): WikilinkOccurrence | null {
  const parsed = parseContent(state.doc.toString());
  return (
    parsed.wikilinks.find((link) => pos >= link.start && pos <= link.end) ?? null
  );
}

export function wikilinkExtension(options: WikilinkOptions): Extension {
  const mouseHandler = EditorView.domEventHandlers({
    mousedown(event, view) {
      if (event.button !== 0) {
        return false;
      }

      const targetElement =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>('.cm-nb-wikilink')
          : null;
      if (targetElement !== null) {
        const target = targetElement.dataset.nbLinkTarget;
        if (target === undefined) {
          return false;
        }
        event.preventDefault();
        options.onOpenWikilink(target);
        return true;
      }

      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (pos === null) {
        return false;
      }

      const link = findWikilinkAt(view.state, pos);
      if (link === null) {
        return false;
      }

      // Com o link revelado (cursor/seleção dentro ou encostado), o clique
      // simples apenas posiciona o cursor; abrir exige Ctrl/Cmd.
      const revealed = selectionTouchesRange(
        view.state,
        view.hasFocus,
        link.start,
        link.end
      );
      if (revealed && !(event.ctrlKey || event.metaKey)) {
        return false;
      }

      event.preventDefault();
      options.onOpenWikilink(link.target);
      return true;
    }
  });

  return [wikilinkDecorationPlugin(options), mouseHandler];
}
