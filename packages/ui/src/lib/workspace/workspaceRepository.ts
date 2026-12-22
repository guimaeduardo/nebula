import {
  DEFAULT_LOCALE,
  PROJECTS_DIRECTORY,
  PROJECT_SUBDIRECTORIES,
  cleanProjectName,
  createWorkspaceSettings,
  isThemeId,
  isValidSlug,
  normalizeProjectColor,
  normalizeProjectIcon,
  parseProjectManifest,
  parseWorkspaceSettings,
  projectFilePath,
  projectManifestPath,
  projectRootPath,
  slugify,
  type LocaleId,
  type ProjectManifest,
  type ThemeId,
  type WorkspaceSettings
} from '@nebula/shared';
import { StorageError, type StorageAdapter } from '#lib/storage/index.ts';
import { buildExampleSeedFiles, type CreateProjectInput } from './templates';

export const SETTINGS_PATH = 'settings.json';

export interface Project {
  slug: string;
  manifest: ProjectManifest;
}

export interface LoadedSettings {
  settings: WorkspaceSettings;
  issues: string[];
  exists: boolean;
}

export interface ListedProjects {
  projects: Project[];
  warnings: string[];
}

function isNotFound(error: unknown): boolean {
  return error instanceof StorageError && error.code === 'not_found';
}

function describeError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.length > 0 ? error.message : fallback;
}

export async function loadWorkspaceSettings(
  adapter: StorageAdapter,
  fallbackTheme: ThemeId
): Promise<LoadedSettings> {
  let raw: string;
  try {
    raw = await adapter.readText(SETTINGS_PATH);
  } catch (error) {
    if (isNotFound(error)) {
      return {
        settings: createWorkspaceSettings(fallbackTheme),
        issues: [],
        exists: false
      };
    }
    throw error;
  }

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return {
      settings: createWorkspaceSettings(fallbackTheme),
      issues: ['settings.json não contém JSON válido; foram usados os valores padrão.'],
      exists: true
    };
  }

  const parsed = parseWorkspaceSettings(value, { fallbackTheme });
  return { settings: parsed.settings, issues: parsed.issues, exists: true };
}

export function writeWorkspaceSettings(
  adapter: StorageAdapter,
  settings: WorkspaceSettings
): Promise<void> {
  return adapter.writeJson(SETTINGS_PATH, settings);
}

export async function listProjects(
  adapter: StorageAdapter,
  locale: LocaleId = DEFAULT_LOCALE
): Promise<ListedProjects> {
  let entries;
  try {
    entries = await adapter.list(PROJECTS_DIRECTORY);
  } catch (error) {
    if (isNotFound(error)) {
      return { projects: [], warnings: [] };
    }
    throw error;
  }

  const projects: Project[] = [];
  const warnings: string[] = [];

  for (const entry of entries) {
    if (entry.kind !== 'directory') {
      continue;
    }
    if (!isValidSlug(entry.name)) {
      warnings.push(`A pasta "projetos/${entry.name}" não tem um slug válido e foi ignorada.`);
      continue;
    }

    const manifestPath = projectManifestPath(entry.name);
    let raw: string;
    try {
      raw = await adapter.readText(manifestPath);
    } catch (error) {
      if (isNotFound(error)) {
        warnings.push(`A pasta "projetos/${entry.name}" não contém project.json e foi ignorada.`);
        continue;
      }
      throw error;
    }

    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      warnings.push(`O project.json de "${entry.name}" não contém JSON válido e foi ignorado.`);
      continue;
    }

    const manifest = parseProjectManifest(value);
    if (manifest === null) {
      warnings.push(`O project.json de "${entry.name}" é inválido e foi ignorado.`);
      continue;
    }

    projects.push({ slug: entry.name, manifest });
  }

  projects.sort((a, b) =>
    a.manifest.name.localeCompare(b.manifest.name, locale, { sensitivity: 'base' })
  );

  return { projects, warnings };
}

function nextSlug(base: string, existingSlugs: ReadonlySet<string>): string {
  let candidate = base;
  let counter = 2;
  while (existingSlugs.has(candidate)) {
    const suffix = `-${counter}`;
    const maxBase = Math.max(1, 60 - suffix.length);
    candidate = `${base.slice(0, maxBase).replace(/-+$/g, '')}${suffix}`;
    counter += 1;
  }
  return candidate;
}

export async function createProjectOnDisk(
  adapter: StorageAdapter,
  input: CreateProjectInput,
  existingSlugs: Iterable<string>,
  locale: LocaleId = DEFAULT_LOCALE
): Promise<Project> {
  const name = cleanProjectName(input.name);
  if (name === null) {
    throw new Error('Informe um nome de setor com até 80 caracteres.');
  }

  const existing = new Set([...existingSlugs]);
  // Também reserva pastas incompletas ou inválidas para nunca reutilizar o seu conteúdo.
  try {
    const entries = await adapter.list(PROJECTS_DIRECTORY);
    for (const entry of entries) {
      if (entry.kind === 'directory') {
        existing.add(entry.name.toLowerCase());
      }
    }
  } catch (error) {
    if (!isNotFound(error)) {
      throw error;
    }
  }
  const slug = nextSlug(slugify(name), existing);
  const manifest: ProjectManifest = {
    version: 1,
    name,
    icon: normalizeProjectIcon(input.icon),
    color: normalizeProjectColor(input.color),
    theme: isThemeId(input.theme) ? input.theme : null,
    createdAt: new Date().toISOString()
  };

  const root = projectRootPath(slug);
  const written: string[] = [];

  try {
    await adapter.ensureDirectory(root);
    for (const subdirectory of PROJECT_SUBDIRECTORIES) {
      await adapter.ensureDirectory(`${root}/${subdirectory}`);
    }

    const seedFiles = input.withExample ? buildExampleSeedFiles(locale) : [];
    for (const seed of seedFiles) {
      const workspacePath = projectFilePath(slug, seed.path);
      await adapter.writeText(workspacePath, seed.content);
      written.push(workspacePath);
    }

    // project.json é gravado por último e funciona como marcador de projeto completo.
    const manifestPath = projectManifestPath(slug);
    await adapter.writeJson(manifestPath, manifest);
    written.push(manifestPath);

    return { slug, manifest };
  } catch (error) {
    for (const workspacePath of written.reverse()) {
      try {
        await adapter.deleteFile(workspacePath);
      } catch {
        // Limpeza best-effort: o erro original é mais relevante para o usuário.
      }
    }
    throw new Error(describeError(error, 'Não foi possível criar o setor na pasta local.'));
  }
}

export function saveProjectManifest(adapter: StorageAdapter, project: Project): Promise<void> {
  return adapter.writeJson(projectManifestPath(project.slug), project.manifest);
}
