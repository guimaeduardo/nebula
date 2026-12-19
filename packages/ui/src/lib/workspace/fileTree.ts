import type { IndexedFile, IndexedFileKind } from '@nebula/core-indexer';

export interface FolderTreeRow {
  type: 'folder';
  path: string;
  name: string;
  depth: number;
}

export interface FileTreeRow {
  type: 'file';
  path: string;
  file: IndexedFile;
  kind: IndexedFileKind;
  depth: number;
}

export type TreeRow = FolderTreeRow | FileTreeRow;

export interface FileTreeSection {
  key: 'notas' | 'boards';
  label: string;
  rows: TreeRow[];
}

interface DirectoryNode {
  folders: Map<string, DirectoryNode>;
  files: Array<{ path: string; file: IndexedFile; kind: IndexedFileKind }>;
}

function emptyNode(): DirectoryNode {
  return { folders: new Map(), files: [] };
}

function compareNames(a: string, b: string): number {
  return a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });
}

function buildSection(root: 'notas' | 'boards', files: IndexedFile[]): TreeRow[] {
  const tree = emptyNode();

  for (const file of files) {
    const segments = file.path.split('/');
    // O primeiro segmento é a raiz da secção (`notas` ou `boards`).
    const relative = segments.slice(1);
    if (relative.length === 0) {
      continue;
    }
    let node = tree;
    for (const folder of relative.slice(0, -1)) {
      let child = node.folders.get(folder);
      if (!child) {
        child = emptyNode();
        node.folders.set(folder, child);
      }
      node = child;
    }
    node.files.push({
      path: file.path,
      file,
      kind: file.kind
    });
  }

  const rows: TreeRow[] = [];

  const visit = (node: DirectoryNode, parentPath: string, depth: number): void => {
    const folders = [...node.folders.entries()].sort(([a], [b]) => compareNames(a, b));
    for (const [name, child] of folders) {
      const path = parentPath.length > 0 ? `${parentPath}/${name}` : name;
      rows.push({ type: 'folder', path: `${root}/${path}`, name, depth });
      visit(child, path, depth + 1);
    }

    const sortedFiles = [...node.files].sort((a, b) => compareNames(a.path, b.path));
    for (const entry of sortedFiles) {
      rows.push({
        type: 'file',
        path: entry.path,
        file: entry.file,
        kind: entry.kind,
        depth
      });
    }
  };

  visit(tree, '', 0);
  return rows;
}

/** Constrói as duas raízes visíveis nesta etapa (`notas/` e `boards/`). */
export function buildFileTreeSections(files: IndexedFile[]): FileTreeSection[] {
  const notes = files.filter((file) => file.kind === 'note');
  const boards = files.filter((file) => file.kind === 'kanban' || file.kind === 'board');

  return [
    { key: 'notas', label: 'notas', rows: buildSection('notas', notes) },
    { key: 'boards', label: 'boards', rows: buildSection('boards', boards) }
  ];
}
