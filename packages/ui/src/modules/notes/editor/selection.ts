import type { EditorState } from '@codemirror/state';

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
