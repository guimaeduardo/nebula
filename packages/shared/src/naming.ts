const SLUG_MAX_LENGTH = 60;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Converte texto livre num slug estável para nomes de pasta e ficheiro. */
export function slugify(value: string, fallback = 'projeto'): string {
  const ascii = value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();

  const slug = ascii
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/g, '');

  return slug.length > 0 ? slug : fallback;
}

export function isValidSlug(value: string): boolean {
  return value.length > 0 && value.length <= SLUG_MAX_LENGTH && SLUG_PATTERN.test(value);
}

/** Identificador opaco para artefactos JSON (kanban, board). */
export function createArtifactId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-z0-9-]/gi, '').toLowerCase() || 'id';
  const time = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 8);
  return `${cleanPrefix}-${time}-${random}`;
}
