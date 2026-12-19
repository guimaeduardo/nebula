import type {
  ProjectSession,
  SelectionRange
} from '../../lib/workspace/projectSession.svelte.ts';

export interface EditorNotice {
  tone: 'info' | 'error';
  text: string;
}

/** Abre um wikilink e devolve um aviso apenas quando o destino não pode ser aberto. */
export async function openWikilinkAction(
  session: ProjectSession,
  target: string
): Promise<EditorNotice | null> {
  const result = await session.openWikilink(target);
  return result.ok ? null : { tone: 'error', text: result.message };
}

/** Extrai a seleção; em caso de sucesso a sessão troca de nota e o editor é remontado. */
export async function extractSelectionAction(
  session: ProjectSession,
  range: SelectionRange
): Promise<EditorNotice | null> {
  const result = await session.extractSelectionToNote(range);
  if (result.ok) {
    return null;
  }
  return { tone: 'error', text: result.message };
}

/** Envia a seleção para o primeiro kanban válido e devolve o resultado para o editor. */
export async function sendToKanbanAction(
  session: ProjectSession,
  range: SelectionRange
): Promise<EditorNotice | null> {
  const result = await session.sendSelectionToKanban(range);
  return result.ok
    ? { tone: 'info', text: result.message }
    : { tone: 'error', text: result.message };
}
