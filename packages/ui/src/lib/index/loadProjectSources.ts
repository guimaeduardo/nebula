import type { IndexSourceFile } from '@nebula/core-indexer';
import { classifyProjectFilePath, projectRootPath } from '@nebula/shared';
import { StorageError, type StorageAdapter } from '#lib/storage/index.ts';

const MAX_DIRECTORY_DEPTH = 16;

function isNotFound(error: unknown): boolean {
  return error instanceof StorageError && error.code === 'not_found';
}

async function collectFromDirectory(
  adapter: StorageAdapter,
  workspaceDirectory: string,
  projectRelativeDirectory: string,
  depth: number,
  collected: Map<string, IndexSourceFile>
): Promise<void> {
  if (depth > MAX_DIRECTORY_DEPTH) {
    return;
  }

  let entries;
  try {
    entries = await adapter.list(workspaceDirectory);
  } catch (error) {
    if (isNotFound(error)) {
      return;
    }
    throw error;
  }

  const files: Array<{ projectPath: string; workspacePath: string; kind: NonNullable<ReturnType<typeof classifyProjectFilePath>> }> = [];

  for (const entry of entries) {
    const projectPath = `${projectRelativeDirectory}/${entry.name}`;

    if (entry.kind === 'directory') {
      await collectFromDirectory(
        adapter,
        entry.path,
        projectPath,
        depth + 1,
        collected
      );
      continue;
    }

    const kind = classifyProjectFilePath(projectPath);
    if (kind !== null) {
      files.push({ projectPath, workspacePath: entry.path, kind });
    }
  }

  const loaded = await Promise.all(
    files.map(async (file): Promise<IndexSourceFile | null> => {
      try {
        const content = await adapter.readText(file.workspacePath);
        return { path: file.projectPath, kind: file.kind, content };
      } catch (error) {
        if (isNotFound(error)) {
          return null;
        }
        throw error;
      }
    })
  );

  for (const source of loaded) {
    if (source !== null) {
      collected.set(source.path, source);
    }
  }
}

/**
 * Lê notas e boards do projecto através do StorageAdapter.
 * Apenas notas Markdown em `notas/` e artefactos kanban/board em `boards/` entram no índice.
 */
export async function loadProjectSources(
  adapter: StorageAdapter,
  projectSlug: string
): Promise<IndexSourceFile[]> {
  const root = projectRootPath(projectSlug);
  const collected = new Map<string, IndexSourceFile>();

  for (const directory of ['notas', 'boards'] as const) {
    await collectFromDirectory(adapter, `${root}/${directory}`, directory, 0, collected);
  }

  return [...collected.values()].sort((a, b) =>
    a.path.localeCompare(b.path, 'en', { numeric: true, sensitivity: 'base' })
  );
}
