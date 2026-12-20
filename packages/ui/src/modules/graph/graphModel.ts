import type {
  GraphEdge,
  GraphNode,
  GraphNodeKind,
  ProjectGraph
} from '@nebula/core-indexer';

export const GRAPH_NODE_KINDS: readonly GraphNodeKind[] = ['note', 'kanban', 'board'];

export const GRAPH_KIND_LABELS: Record<GraphNodeKind, string> = {
  note: 'Nota',
  kanban: 'Kanban',
  board: 'Board'
};

export interface GraphFilters {
  kinds: Record<GraphNodeKind, boolean>;
  tag: string | null;
  hideOrphans: boolean;
}

export interface GraphIndex {
  nodesById: Map<string, GraphNode>;
  neighborsById: Map<string, Set<string>>;
  orphans: Set<string>;
}

export interface VisibleGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  nodeIds: Set<string>;
}

export function createGraphFilters(): GraphFilters {
  return {
    kinds: { note: true, kanban: true, board: true },
    tag: null,
    hideOrphans: false
  };
}

/** Índice de consulta construído sobre o grafo completo, independente dos filtros. */
export function createGraphIndex(graph: ProjectGraph): GraphIndex {
  const nodesById = new Map<string, GraphNode>();
  const neighborsById = new Map<string, Set<string>>();

  for (const node of graph.nodes) {
    nodesById.set(node.id, node);
    neighborsById.set(node.id, new Set());
  }
  for (const edge of graph.edges) {
    neighborsById.get(edge.a)?.add(edge.b);
    neighborsById.get(edge.b)?.add(edge.a);
  }

  const orphans = new Set<string>();
  for (const node of graph.nodes) {
    if ((neighborsById.get(node.id)?.size ?? 0) === 0) {
      orphans.add(node.id);
    }
  }

  return { nodesById, neighborsById, orphans };
}

/**
 * Aplica os filtros de visualização. "Órfão" usa sempre o grau no grafo
 * completo: esconder um tipo não transforma os vizinhos restantes em órfãos.
 */
export function filterGraph(
  graph: ProjectGraph,
  index: GraphIndex,
  filters: GraphFilters
): VisibleGraph {
  const nodeIds = new Set<string>();
  const nodes: GraphNode[] = [];

  for (const node of graph.nodes) {
    if (!filters.kinds[node.kind]) {
      continue;
    }
    if (filters.hideOrphans && index.orphans.has(node.id)) {
      continue;
    }
    if (filters.tag !== null && !node.tags.includes(filters.tag)) {
      continue;
    }
    nodeIds.add(node.id);
    nodes.push(node);
  }

  const edges = graph.edges.filter((edge) => nodeIds.has(edge.a) && nodeIds.has(edge.b));
  return { nodes, edges, nodeIds };
}

/** Vizinhos visíveis de um nó, incluindo o próprio nó para o destaque de foco. */
export function focusNeighborhood(
  index: GraphIndex,
  visibleIds: ReadonlySet<string>,
  nodeId: string | null
): Set<string> | null {
  if (nodeId === null || !visibleIds.has(nodeId)) {
    return null;
  }
  const focused = new Set<string>([nodeId]);
  for (const neighbor of index.neighborsById.get(nodeId) ?? []) {
    if (visibleIds.has(neighbor)) {
      focused.add(neighbor);
    }
  }
  return focused;
}

export function visibleNeighbors(
  index: GraphIndex,
  visibleIds: ReadonlySet<string>,
  nodeId: string
): string[] {
  const result: string[] = [];
  for (const neighbor of index.neighborsById.get(nodeId) ?? []) {
    if (visibleIds.has(neighbor)) {
      result.push(neighbor);
    }
  }
  return result;
}

export function collectGraphTags(graph: ProjectGraph): string[] {
  const tags = new Set<string>();
  for (const node of graph.nodes) {
    for (const tag of node.tags) {
      tags.add(tag);
    }
  }
  return [...tags].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
}

export function graphHasActiveFilters(filters: GraphFilters): boolean {
  return (
    !filters.kinds.note ||
    !filters.kinds.kanban ||
    !filters.kinds.board ||
    filters.tag !== null ||
    filters.hideOrphans
  );
}
