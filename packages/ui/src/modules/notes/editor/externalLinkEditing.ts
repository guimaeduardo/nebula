import { EditorSelection } from '@codemirror/state';
import type { Command } from '@codemirror/view';

/**
 * Converte a seleção em `[texto](https://)` e deixa o URL selecionado para
 * substituição imediata pela digitação.
 */
export const formatExternalLink: Command = (view) => {
  const state = view.state;
  const selection = state.selection.main;
  if (selection.empty) {
    return false;
  }
  const selected = state.sliceDoc(selection.from, selection.to);
  if (selected.trim().length === 0 || /[\r\n]/.test(selected)) {
    return false;
  }

  const prefix = `[${selected}](`;
  const placeholder = 'https://';
  const insert = `${prefix}${placeholder})`;
  const urlFrom = selection.from + prefix.length;
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert },
    selection: EditorSelection.single(urlFrom, urlFrom + placeholder.length),
    userEvent: 'input.format',
    scrollIntoView: true
  });
  return true;
};
