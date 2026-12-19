import type { LinkStatus } from './types';

export interface ResolvableFile {
  path: string;
  title: string;
  kind: 'note' | 'kanban' | 'board';
}

export interface LinkResolution {
  status: LinkStatus;
  targetPath: string | null;
  candidates: string[];
}

export type LinkResolver = (target: string) => LinkResolution;

function normalizePathKey(path: string): string {
  return path.normalize('NFC').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
}

function stripKnownExtension(value: string): string {
  const lower = value.toLowerCase();
  for (const suffix of ['.kanban.json', '.board.json', '.md']) {
    if (lower.endsWith(suffix)) {
      return value.slice(0, -suffix.length);
    }
  }
  return value;
}

/** Remove a extensão de artefacto de um nome-base, preservando a grafia original. */
export function stripArtifactExtension(value: string): string {
  return stripKnownExtension(value);
}

/** Chave de comparação para títulos e nomes-base: sem acentos, caixa ou separadores. */
export function nameKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[-_./]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function baseName(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash === -1 ? path : path.slice(slash + 1);
}

function unsafeTarget(target: string): boolean {
  return (
    target.length === 0 ||
    target.startsWith('/') ||
    target.includes('\\') ||
    target.split('/').some((segment) => segment === '..')
  );
}

export function buildLinkResolver(files: readonly ResolvableFile[]): LinkResolver {
  const byPath = new Map<string, string>();
  const byName = new Map<string, Set<string>>();

  const addName = (rawName: string, path: string): void => {
    const key = nameKey(rawName);
    if (key.length === 0) {
      return;
    }
    const existing = byName.get(key);
    if (existing) {
      existing.add(path);
    } else {
      byName.set(key, new Set([path]));
    }
  };

  for (const file of files) {
    byPath.set(normalizePathKey(file.path), file.path);
    addName(file.title, file.path);
    addName(stripKnownExtension(baseName(file.path)), file.path);
  }

  const resolve = (rawTarget: string): LinkResolution => {
    const target = rawTarget.trim();
    if (unsafeTarget(target)) {
      return { status: 'unresolved', targetPath: null, candidates: [] };
    }

    const pathKey = normalizePathKey(target);
    const pathCandidates = new Set<string>();
    pathCandidates.add(pathKey);

    const lower = target.toLowerCase();
    if (!lower.endsWith('.md') && !lower.endsWith('.json')) {
      pathCandidates.add(`${pathKey}.md`);
      pathCandidates.add(`${pathKey}.kanban.json`);
      pathCandidates.add(`${pathKey}.board.json`);
    } else if (lower.endsWith('.kanban') || lower.endsWith('.board')) {
      pathCandidates.add(`${pathKey}.json`);
    }

    const pathMatches = new Set<string>();
    for (const candidate of pathCandidates) {
      const match = byPath.get(candidate);
      if (match) {
        pathMatches.add(match);
      }
    }

    if (pathMatches.size === 1) {
      const [match] = pathMatches;
      return { status: 'resolved', targetPath: match ?? null, candidates: [...pathMatches].sort() };
    }
    if (pathMatches.size > 1) {
      return { status: 'ambiguous', targetPath: null, candidates: [...pathMatches].sort() };
    }

    if (target.includes('/')) {
      return { status: 'unresolved', targetPath: null, candidates: [] };
    }

    const key = nameKey(stripKnownExtension(target));
    const nameMatches = key.length > 0 ? [...(byName.get(key) ?? [])].sort() : [];

    if (nameMatches.length === 1) {
      return { status: 'resolved', targetPath: nameMatches[0] ?? null, candidates: nameMatches };
    }
    if (nameMatches.length > 1) {
      return { status: 'ambiguous', targetPath: null, candidates: nameMatches };
    }

    return { status: 'unresolved', targetPath: null, candidates: [] };
  };

  return resolve;
}
