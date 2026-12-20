import {
  startCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult
} from '@codemirror/autocomplete';
import { buildLinkResolver, type IndexedFile } from '@nebula/core-indexer';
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

function foldSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

function completionTarget(file: IndexedFile, resolve: ReturnType<typeof buildLinkResolver>): string {
  const byTitle = /[[\]|#]/.test(file.title) ? null : resolve(file.title);
  if (byTitle?.status === 'resolved' && byTitle.targetPath === file.path) {
    return file.title;
  }
  return file.path;
}

function buildCompletionOptions(
  files: readonly IndexedFile[],
  currentPath: string | null,
  fragment: string
): Completion[] {
  const resolver = buildLinkResolver(files);
  const needle = foldSearch(fragment);
  const catalog = i18n.catalog;
  const locale = i18n.locale;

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
    .sort((a, b) => a.title.localeCompare(b.title, locale, { sensitivity: 'base' }))
    .map((file): Completion => {
      const target = completionTarget(file, resolver);
      return {
        label: target,
        displayLabel: file.title,
        detail: catalog.notes.kinds[file.kind],
        info: file.path,
        type: file.kind,
        apply(view, completion, from, to) {
          const inserted = typeof completion.label === 'string' ? completion.label : '';
          const hasClosing = view.state.sliceDoc(to, to + 2) === ']]';
          const insert = hasClosing ? inserted : `${inserted}]]`;
          const cursor = from + inserted.length + 2;
          view.dispatch({
            changes: { from, to, insert },
            selection: { anchor: cursor },
            userEvent: 'input.complete',
            scrollIntoView: true
          });
        }
      };
    });
}

function wikilinkCompletionSource(options: WikilinkOptions) {
  return (context: CompletionContext): CompletionResult | null => {
    const line = context.state.doc.lineAt(context.pos);
    const before = context.state.sliceDoc(line.from, context.pos);
    const open = before.lastIndexOf('[[');
    if (open === -1) {
      return null;
    }

    const fragment = before.slice(open + 2);
    if (/[[\]|#]/.test(fragment)) {
      return null;
    }

    const from = line.from + open + 2;
    const completions = buildCompletionOptions(
      options.getFiles(),
      options.getCurrentPath(),
      fragment
    );
    if (completions.length === 0) {
      return null;
    }

    return {
      from,
      options: completions,
      filter: false
    };
  };
}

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

export { wikilinkCompletionSource };
