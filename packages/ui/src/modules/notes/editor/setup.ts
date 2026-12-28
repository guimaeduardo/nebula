import { autocompletion } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { Annotation, Compartment, EditorState, Transaction, type Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import type { IndexedFile } from '@nebula/core-indexer';
import {
  continueList,
  deletePairBackward,
  editingRules
} from './editing';
import { externalLinks } from './externalLinks';
import { livePreview } from './livePreview';
import {
  tagCompletionSource,
  wikilinkCompletionSource,
  type NoteCompletionOptions
} from './completion';
import { wikilinkExtension, type WikilinkOptions } from './wikilinks';

export interface CreateNoteEditorOptions {
  doc: string;
  ariaLabel: string;
  getFiles: () => readonly IndexedFile[];
  getCurrentPath: () => string | null;
  getTags: () => readonly string[];
  onOpenWikilink: (target: string) => void;
  onOpenExternal: (url: string) => void;
  onChange: (content: string) => void;
}

const editableCompartment = new Compartment();
const externalContentChange = Annotation.define<boolean>();

const noteEditorTheme = EditorView.theme({
  '&': {
    height: '100%',
    minHeight: '0',
    backgroundColor: 'transparent',
    color: 'var(--text-primary)',
    fontSize: '0.94rem'
  },
  '&.cm-focused': {
    outline: 'none'
  },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'var(--font-sans)',
    lineHeight: '1.75'
  },
  '.cm-content': {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: '920px',
    minHeight: '100%',
    margin: '0 auto',
    padding: 'clamp(20px, 3.4vw, 38px) clamp(18px, 4vw, 48px) 56px',
    caretColor: 'var(--accent)'
  },
  '.cm-line': {
    padding: '0 2px'
  },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: 'var(--accent)',
    borderLeftWidth: '2px'
  },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
    backgroundColor: 'color-mix(in srgb, var(--accent) 28%, transparent)'
  },
  '.cm-nb-wikilink': {
    color: 'var(--accent)',
    fontWeight: '560',
    textDecoration: 'underline',
    textDecorationColor: 'color-mix(in srgb, var(--accent) 50%, transparent)',
    textUnderlineOffset: '3px',
    cursor: 'pointer'
  },
  '.cm-nb-wikilink-source': {
    color: 'var(--accent)',
    fontWeight: '560',
    textDecoration: 'underline',
    textDecorationColor: 'color-mix(in srgb, var(--accent) 40%, transparent)',
    textUnderlineOffset: '3px'
  },
  '.cm-nb-external-link': {
    color: 'var(--success)',
    fontWeight: '560',
    textDecoration: 'underline',
    textDecorationStyle: 'solid',
    textDecorationColor: 'color-mix(in srgb, var(--success) 55%, transparent)',
    textUnderlineOffset: '3px',
    cursor: 'pointer'
  },
  '.cm-nb-external-link::after': {
    content: '"↗"',
    marginLeft: '2px',
    fontSize: '0.74em',
    opacity: '0.78',
    textDecoration: 'none'
  },
  '.cm-nb-external-link-source': {
    color: 'var(--success)',
    fontWeight: '560',
    textDecoration: 'underline',
    textDecorationColor: 'color-mix(in srgb, var(--success) 40%, transparent)',
    textUnderlineOffset: '3px'
  },
  '.cm-nb-tag': {
    padding: '1px 4px',
    borderRadius: '5px',
    backgroundColor: 'var(--pomodoro-soft)',
    color: 'var(--pomodoro)',
    fontSize: '0.9em',
    fontWeight: '560'
  },
  '.cm-nb-strong': {
    color: 'var(--text-primary)',
    fontWeight: '720'
  },
  '.cm-nb-em': {
    fontStyle: 'italic'
  },
  '.cm-nb-strike': {
    color: 'var(--text-muted)',
    textDecoration: 'line-through'
  },
  '.cm-nb-code': {
    padding: '1px 4px',
    border: '1px solid var(--border-subtle)',
    borderRadius: '5px',
    backgroundColor: 'var(--bg-input)',
    fontFamily: 'var(--font-mono)',
    fontSize: '0.88em'
  },
  '.cm-nb-codeblock': {
    backgroundColor: 'var(--bg-elevated)',
    fontFamily: 'var(--font-mono)',
    fontSize: '0.88em'
  },
  '.cm-nb-h1': {
    fontSize: '1.72em',
    fontWeight: '720',
    lineHeight: '1.3',
    letterSpacing: '-0.025em'
  },
  '.cm-nb-h2': {
    fontSize: '1.4em',
    fontWeight: '700',
    lineHeight: '1.35',
    letterSpacing: '-0.018em'
  },
  '.cm-nb-h3': {
    fontSize: '1.18em',
    fontWeight: '680',
    lineHeight: '1.4'
  },
  '.cm-nb-h4': {
    fontSize: '1.05em',
    fontWeight: '660'
  },
  '.cm-nb-h5': {
    fontSize: '0.98em',
    fontWeight: '640',
    color: 'var(--text-secondary)'
  },
  '.cm-nb-h6': {
    fontSize: '0.9em',
    fontWeight: '640',
    color: 'var(--text-muted)',
    letterSpacing: '0.03em',
    textTransform: 'uppercase'
  },
  '.cm-nb-listmark': {
    color: 'var(--text-muted)',
    fontVariantNumeric: 'tabular-nums'
  },
  '.cm-nb-bullet': {
    display: 'inline-block',
    minWidth: '0.8em',
    color: 'var(--accent)',
    fontWeight: '700'
  },
  '.cm-nb-checkbox': {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '15px',
    height: '15px',
    marginRight: '3px',
    padding: '0',
    appearance: 'none',
    border: '1.5px solid var(--border-strong)',
    borderRadius: '4px',
    backgroundColor: 'transparent',
    color: 'var(--accent-contrast)',
    fontFamily: 'inherit',
    fontSize: '10px',
    fontWeight: '800',
    lineHeight: '1',
    verticalAlign: '-2px',
    cursor: 'pointer',
    transition: 'border-color 120ms ease, background-color 120ms ease'
  },
  '.cm-nb-checkbox:hover': {
    borderColor: 'var(--accent)'
  },
  '.cm-nb-checkbox:focus-visible': {
    outline: '2px solid var(--focus-ring)',
    outlineOffset: '1px'
  },
  '.cm-nb-checkbox--checked': {
    borderColor: 'var(--accent)',
    backgroundColor: 'var(--accent)'
  },
  '.cm-nb-task-done': {
    color: 'var(--text-muted)',
    textDecoration: 'line-through',
    textDecorationColor: 'color-mix(in srgb, var(--text-muted) 55%, transparent)'
  },
  '.cm-tooltip': {
    border: '1px solid var(--border-strong)',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--bg-elevated)',
    color: 'var(--text-primary)',
    boxShadow: 'var(--shadow-md)',
    overflow: 'hidden'
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': {
    maxHeight: '248px',
    padding: '4px',
    fontFamily: 'var(--font-sans)'
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
    display: 'flex',
    alignItems: 'baseline',
    gap: '8px',
    padding: '6px 8px',
    borderRadius: 'var(--radius-xs)',
    color: 'var(--text-primary)',
    fontSize: '0.79rem'
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
    backgroundColor: 'var(--bg-accent-soft)',
    color: 'var(--text-primary)'
  },
  '.cm-tooltip-autocomplete .cm-completionLabel': {
    fontWeight: '600'
  },
  '.cm-tooltip-autocomplete .cm-completionDetail': {
    marginLeft: 'auto',
    color: 'var(--text-muted)',
    fontSize: '0.7rem',
    fontStyle: 'normal'
  },
  '.cm-tooltip-autocomplete .cm-completionMatchedText': {
    color: 'var(--accent)',
    textDecoration: 'none'
  }
});

function editorExtensions(options: CreateNoteEditorOptions): Extension[] {
  const wikilinkOptions: WikilinkOptions = {
    getFiles: options.getFiles,
    getCurrentPath: options.getCurrentPath,
    onOpenWikilink: options.onOpenWikilink
  };
  const completionOptions: NoteCompletionOptions = {
    getFiles: options.getFiles,
    getCurrentPath: options.getCurrentPath,
    getTags: options.getTags
  };

  return [
    history(),
    // markdownLanguage acrescenta GFM (listas de tarefas e riscado) ao CommonMark.
    markdown({
      base: markdownLanguage,
      addKeymap: false,
      completeHTMLTags: false
    }),
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({
      'aria-label': options.ariaLabel,
      spellcheck: 'false',
      autocapitalize: 'off',
      autocorrect: 'off'
    }),
    editableCompartment.of(EditorView.editable.of(true)),
    keymap.of([
      { key: 'Enter', run: continueList },
      { key: 'Backspace', run: deletePairBackward },
      ...defaultKeymap,
      ...historyKeymap,
      indentWithTab
    ]),
    editingRules,
    wikilinkExtension(wikilinkOptions),
    externalLinks({ onOpenExternal: options.onOpenExternal }),
    autocompletion({
      override: [
        wikilinkCompletionSource(completionOptions),
        tagCompletionSource(completionOptions)
      ],
      activateOnTyping: true,
      activateOnTypingDelay: 60,
      icons: false,
      maxRenderedOptions: 12
    }),
    livePreview,
    noteEditorTheme,
    EditorView.updateListener.of((update) => {
      if (
        update.docChanged &&
        !update.transactions.some((transaction) => transaction.annotation(externalContentChange))
      ) {
        options.onChange(update.state.doc.toString());
      }
    })
  ];
}

export function createNoteEditor(
  parent: HTMLElement,
  options: CreateNoteEditorOptions
): EditorView {
  const state = EditorState.create({
    doc: options.doc,
    extensions: editorExtensions(options)
  });

  return new EditorView({ state, parent });
}

/** Suspende a edição durante operações assíncronas que dependem da seleção atual. */
export function setEditorEditable(view: EditorView, editable: boolean): void {
  view.dispatch({
    effects: editableCompartment.reconfigure(EditorView.editable.of(editable))
  });
}

/**
 * Reconcilia o documento com conteúdo já persistido externamente (por exemplo,
 * uma reescrita de referências). Substitui apenas o intervalo divergente, mantém
 * a seleção mapeada e não dispara `onChange` nem adiciona ao histórico.
 */
export function replaceEditorContent(view: EditorView, content: string): void {
  const current = view.state.doc.toString();
  if (current === content) {
    return;
  }

  let start = 0;
  const sharedLength = Math.min(current.length, content.length);
  while (start < sharedLength && current[start] === content[start]) {
    start += 1;
  }

  let oldEnd = current.length;
  let newEnd = content.length;
  while (oldEnd > start && newEnd > start && current[oldEnd - 1] === content[newEnd - 1]) {
    oldEnd -= 1;
    newEnd -= 1;
  }

  view.dispatch({
    changes: { from: start, to: oldEnd, insert: content.slice(start, newEnd) },
    annotations: [externalContentChange.of(true), Transaction.addToHistory.of(false)]
  });
}
