export const SPACE_PROJECT_ICONS = [
  '',
  '🪐',
  '🌌',
  '🛸',
  '☄️',
  '🛰️',
  '🔭',
  '🌑',
  '✨',
  '🚀',
  '🌠'
] as const;

const SPACE_ICON_SET = new Set<string>(SPACE_PROJECT_ICONS);

export interface ProjectIconChoice {
  value: string;
  isLegacy: boolean;
}

/**
 * Opções do seletor de ícones. Um ícone já guardado fora do conjunto espacial é
 * mantido como opção extra para continuar visível e selecionável ao editar.
 */
export function getProjectIconChoices(currentIcon: string | null | undefined): ProjectIconChoice[] {
  const choices: ProjectIconChoice[] = SPACE_PROJECT_ICONS.map((value) => ({
    value,
    isLegacy: false
  }));
  const saved = currentIcon ?? '';

  if (saved.length > 0 && !SPACE_ICON_SET.has(saved)) {
    choices.push({ value: saved, isLegacy: true });
  }

  return choices;
}
