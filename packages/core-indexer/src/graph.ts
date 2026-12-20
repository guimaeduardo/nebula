import type {
  GraphEdge,
  GraphEdgeKind,
  GraphNode,
  GraphNodeKind,
  ProjectGraph
} from './types';

export interface GraphBuildNode {
  path: string;
  title: string;
  kind: GraphNodeKind;
  tags: readonly string[];
}

export interface GraphBuildReference {
  sourcePath: string;
  targetPath: string;
  kind: GraphEdgeKind;
}

const EDGE_KIND_ORDER: readonly GraphEdgeKind[] = ['wikilink', 'note-ref', 'linked-note'];

function comparePaths(a: string, b: string): number {
  return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
}

function edgeId(a: string, b: string): string {
  return JSON.stringify([a, b]);
}

/**
 * Constrói o grafo não direcionado do projeto. Arestas para ficheiros
 * inexistentes ou auto-referências são descartadas; referências repetidas
 * entre o mesmo par são agregadas preservando os tipos e a contagem.
 */
export function buildProjectGraph(
  inputNodes: readonly GraphBuildNode[],
  references: readonly GraphBuildReference[]
): ProjectGraph {
  const sortedNodes = [...inputNodes].sort((a, b) => comparePaths(a.path, b.path));
  const knownPaths = new Set(sortedNodes.map((node) => node.path));
  const edgesByKey = new Map<string, { a: string; b: string; kinds: Set<GraphEdgeKind>; count: number }>();

  for (const reference of references) {
    const { sourcePath, targetPath, kind } = reference;
    if (sourcePath === targetPath) {
      continue;
    }
    if (!knownPaths.has(sourcePath) || !knownPaths.has(targetPath)) {
      continue;
    }
    const [a, b] = sourcePath < targetPath ? [sourcePath, targetPath] : [targetPath, sourcePath];
    const id = edgeId(a, b);
    const existing = edgesByKey.get(id);
    if (existing) {
      existing.kinds.add(kind);
      existing.count += 1;
    } else {
      edgesByKey.set(id, { a, b, kinds: new Set([kind]), count: 1 });
    }
  }

  const neighbors = new Map<string, Set<string>>();
  for (const node of sortedNodes) {
    neighbors.set(node.path, new Set());
  }

  const edges: GraphEdge[] = [...edgesByKey.entries()]
    .map(([id, edge]) => ({
      id,
      a: edge.a,
      b: edge.b,
      kinds: EDGE_KIND_ORDER.filter((kind) => edge.kinds.has(kind)),
      count: edge.count
    }))
    .sort((left, right) => comparePaths(left.a, right.a) || comparePaths(left.b, right.b));

  for (const edge of edges) {
    neighbors.get(edge.a)?.add(edge.b);
    neighbors.get(edge.b)?.add(edge.a);
  }

  const nodes: GraphNode[] = sortedNodes.map((node) => ({
    id: node.path,
    path: node.path,
    title: node.title,
    kind: node.kind,
    tags: [...node.tags],
    degree: neighbors.get(node.path)?.size ?? 0
  }));

  return { nodes, edges };
}
