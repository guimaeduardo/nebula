import type { Project } from './workspaceRepository';

/** Um setor só pode ser excluído quando existe pelo menos outro setor válido. */
export function canDeleteProject(projects: readonly Project[], slug: string): boolean {
  return projects.length > 1 && projects.some((project) => project.slug === slug);
}

/**
 * Escolhe o setor vizinho na lista ordenada: o próximo ou, no fim da lista,
 * o anterior. Devolve null quando não há outro setor.
 */
export function chooseNextProject(
  projects: readonly Project[],
  deletedSlug: string
): Project | null {
  const index = projects.findIndex((project) => project.slug === deletedSlug);
  if (index === -1 || projects.length <= 1) {
    return null;
  }
  return projects[index + 1] ?? projects[index - 1] ?? null;
}
