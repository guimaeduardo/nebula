import { isValidSlug } from './naming';
import { isThemeId, type ThemeId } from './theme';

export const PROJECTS_DIRECTORY = 'projetos';
export const PROJECT_MANIFEST_FILE = 'project.json';
export const PROJECT_NAME_MAX_LENGTH = 80;
export const PROJECT_ICON_MAX_LENGTH = 16;
export const PROJECT_SUBDIRECTORIES = ['notas', 'anexos', 'boards', 'grafos'] as const;

export interface ProjectManifest {
  version: 1;
  name: string;
  icon: string | null;
  color: string | null;
  /** null = herda o tema global de settings.json. */
  theme: ThemeId | null;
  createdAt: string;
}

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export function cleanProjectName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed.length === 0 || trimmed.length > PROJECT_NAME_MAX_LENGTH) {
    return null;
  }
  return trimmed;
}

export function normalizeProjectColor(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return HEX_COLOR_PATTERN.test(trimmed) ? trimmed.toLowerCase() : null;
}

export function normalizeProjectIcon(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > PROJECT_ICON_MAX_LENGTH) {
    return null;
  }
  return trimmed;
}

export function parseProjectManifest(value: unknown): ProjectManifest | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }

  const record = value as Record<string, unknown>;
  const name = cleanProjectName(record.name);
  const createdAt = typeof record.createdAt === 'string' ? record.createdAt.trim() : '';

  if (record.version !== 1 || name === null || createdAt.length === 0) {
    return null;
  }

  return {
    version: 1,
    name,
    icon: normalizeProjectIcon(record.icon),
    color: normalizeProjectColor(record.color),
    theme: isThemeId(record.theme) ? record.theme : null,
    createdAt
  };
}

export function projectRootPath(slug: string): string {
  if (!isValidSlug(slug)) {
    throw new Error(`Slug de projecto inválido: "${slug}".`);
  }
  return `${PROJECTS_DIRECTORY}/${slug}`;
}

export function projectFilePath(slug: string, relativePath: string): string {
  return `${projectRootPath(slug)}/${relativePath}`;
}

export function projectManifestPath(slug: string): string {
  return projectFilePath(slug, PROJECT_MANIFEST_FILE);
}
