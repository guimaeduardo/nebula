import type { ProjectGraph } from '@nebula/core-indexer';
import { createGraphFilters, type GraphFilters } from './graphModel';
import type { GraphCamera } from './graphRenderer';
import type { SimulationPoint } from './graphSimulation';

/** Estado efémero do grafo, mantido apenas em memória durante a sessão da SPA. */
export class GraphScene {
  filters = $state<GraphFilters>(createGraphFilters());
  selectedId = $state<string | null>(null);
  positions = new Map<string, SimulationPoint>();
  camera: GraphCamera | null = null;

  resetFilters(): void {
    this.filters = createGraphFilters();
  }

  prune(graph: ProjectGraph): void {
    const validIds = new Set(graph.nodes.map((node) => node.id));
    for (const id of this.positions.keys()) {
      if (!validIds.has(id)) {
        this.positions.delete(id);
      }
    }
    if (this.selectedId !== null && !validIds.has(this.selectedId)) {
      this.selectedId = null;
    }
    const activeTag = this.filters.tag;
    if (activeTag !== null) {
      const tagExists = graph.nodes.some((node) => node.tags.includes(activeTag));
      if (!tagExists) {
        this.filters.tag = null;
      }
    }
  }
}

const scenes = new Map<string, GraphScene>();

export function getGraphScene(slug: string): GraphScene {
  const existing = scenes.get(slug);
  if (existing !== undefined) {
    return existing;
  }
  const scene = new GraphScene();
  scenes.set(slug, scene);
  return scene;
}
