import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import type { IndexedFile } from '@nebula/core-indexer';
import {
  buildMentionCandidates,
  detectMention,
  mentionInsertion,
  type MentionKind,
  type MentionMatch
} from '#lib/editor/autocomplete/mentions.ts';
import { i18n } from '#lib/i18n/i18n.svelte.ts';

export interface NoteCompletionOptions {
  getFiles: () => readonly IndexedFile[];
  getCurrentPath: () => string | null;
  getTags: () => readonly string[];
}

function completionSource(
  kind: MentionKind,
  options: NoteCompletionOptions
): (context: CompletionContext) => CompletionResult | null {
  return (context) => {
    const line = context.state.doc.lineAt(context.pos);
    const before = context.state.sliceDoc(line.from, context.pos);
    const relative = detectMention(before, before.length);
    if (relative === null || relative.kind !== kind) {
      return null;
    }

    const match: MentionMatch = {
      ...relative,
      from: line.from + relative.from,
      to: line.from + relative.to
    };
    const candidates = buildMentionCandidates(
      match,
      kind === 'wikilink' ? options.getFiles() : [],
      kind === 'tag' ? options.getTags() : [],
      options.getCurrentPath()
    );
    if (candidates.length === 0) {
      return null;
    }

    const catalog = i18n.catalog;
    const completionOptions = candidates.map((candidate): Completion => {
      return {
        label: candidate.insertText,
        displayLabel: candidate.label,
        detail:
          candidate.kind === 'tag'
            ? catalog.notes.autocompleteTag
            : catalog.notes.kinds[candidate.kind],
        info: candidate.description,
        type: candidate.kind === 'tag' ? 'keyword' : candidate.kind,
        apply(view, _completion, from, to) {
          const insertion = mentionInsertion(
            view.state.doc.toString(),
            { ...match, from, to },
            candidate
          );
          view.dispatch({
            changes: { from: insertion.from, to: insertion.to, insert: insertion.insert },
            selection: { anchor: insertion.caret },
            userEvent: 'input.complete',
            scrollIntoView: true
          });
        }
      };
    });

    return {
      from: match.from,
      options: completionOptions,
      filter: false
    };
  };
}

export function wikilinkCompletionSource(
  options: NoteCompletionOptions
): (context: CompletionContext) => CompletionResult | null {
  return completionSource('wikilink', options);
}

export function tagCompletionSource(
  options: NoteCompletionOptions
): (context: CompletionContext) => CompletionResult | null {
  return completionSource('tag', options);
}
