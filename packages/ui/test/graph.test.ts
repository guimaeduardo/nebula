import assert from 'node:assert/strict';
import test from 'node:test';
import type { ProjectGraph } from '@nebula/core-indexer';
import {
  collectGraphTags,
  createGraphFilters,
  createGraphIndex,
  filterGraph,
  focusNeighborhood
} from '../src/modules/graph/graphModel';
import { GraphSimulation } from '../src/modules/graph/graphSimulation';

const graph: ProjectGraph = {
  nodes: [
    { id: 'notas/a.md', path: 'notas/a.md', title: 'A', kind: 'note', tags: ['alfa'], degree: 1 },
    {
      id: 'boards/t.kanban.json',
      path: 'boards/t.kanban.json',
      title: 'T',
      kind: 'kanban',
      tags: ['beta'],
      degree: 1
    },
    {
      id: 'boards/m.board.json',
      path: 'boards/m.board.json',
      title: 'M',
      kind: 'board',
      tags: ['alfa'],
      degree: 0
    }
  ],
  edges: [
    {
      id: '["boards/t.kanban.json","notas/a.md"]',
      a: 'boards/t.kanban.json',
      b: 'notas/a.md',
      kinds: ['wikilink'],
      count: 1
    }
  ]
};

test('filtros combinam tipo, tag e órfãos calculados sobre o grafo completo', () => {
  const index = createGraphIndex(graph);
  assert.deepEqual([...index.orphans], ['boards/m.board.json']);

  const filters = createGraphFilters();
  assert.equal(filterGraph(graph, index, filters).nodes.length, 3);

  filters.kinds.kanban = false;
  let visible = filterGraph(graph, index, filters);
  assert.deepEqual(
    visible.nodes.map((node) => node.id),
    ['notas/a.md', 'boards/m.board.json']
  );
  assert.equal(visible.edges.length, 0);

  filters.hideOrphans = true;
  visible = filterGraph(graph, index, filters);
  assert.deepEqual(
    visible.nodes.map((node) => node.id),
    ['notas/a.md']
  );

  filters.kinds.kanban = true;
  filters.hideOrphans = false;
  filters.tag = 'beta';
  visible = filterGraph(graph, index, filters);
  assert.deepEqual(
    visible.nodes.map((node) => node.id),
    ['boards/t.kanban.json']
  );
  assert.equal(visible.edges.length, 0);
});

test('destaque de foco inclui apenas o nó e vizinhos visíveis', () => {
  const index = createGraphIndex(graph);
  const visible = filterGraph(graph, index, createGraphFilters());
  assert.deepEqual([...(focusNeighborhood(index, visible.nodeIds, 'notas/a.md') ?? [])].sort(), [
    'boards/t.kanban.json',
    'notas/a.md'
  ]);
  assert.equal(focusNeighborhood(index, visible.nodeIds, 'inexistente'), null);
  assert.deepEqual(collectGraphTags(graph), ['alfa', 'beta']);
});

test('simulação é determinística e arrefece até parar', () => {
  const run = () => {
    const simulation = new GraphSimulation();
    simulation.sync(graph.nodes, graph.edges, { initial: true });
    for (let step = 0; step < 30; step += 1) {
      simulation.step();
    }
    return simulation
      .positions()
      .map((node) => [node.id, Math.round(node.x * 1000), Math.round(node.y * 1000)]);
  };

  assert.deepEqual(run(), run());

  const simulation = new GraphSimulation();
  simulation.sync(graph.nodes, graph.edges, { initial: true });
  assert.equal(simulation.isHot(), true);
  simulation.settle();
  assert.equal(simulation.isHot(), false);
  assert.equal(simulation.getAlpha(), 0);
});

test('arrastar fixa o nó e libertá-lo volta a permitir movimento', () => {
  const simulation = new GraphSimulation();
  simulation.sync(graph.nodes, graph.edges, { initial: true });
  simulation.settle();

  simulation.pin('notas/a.md', { x: 420, y: -180 });
  for (let step = 0; step < 15; step += 1) {
    simulation.step();
  }
  assert.deepEqual(
    simulation.positions().map((node) => [node.id, node.x, node.y]).find(([id]) => id === 'notas/a.md'),
    ['notas/a.md', 420, -180]
  );
  assert.equal(simulation.isHot(), true);

  simulation.pin('notas/a.md', null);
  for (let step = 0; step < 10; step += 1) {
    simulation.step();
  }
  const released = simulation.getNode('notas/a.md');
  assert.ok(released !== null && (released.x !== 420 || released.y !== -180));
  assert.equal(released?.pinned, false);
});

test('sync preserva posições ao filtrar e ao voltar a mostrar um nó', () => {
  const simulation = new GraphSimulation();
  simulation.sync(graph.nodes, graph.edges, { initial: true });
  simulation.settle();
  const before = simulation.getNode('boards/m.board.json');
  assert.ok(before !== null);
  const saved = { x: before.x, y: before.y };

  simulation.sync(
    graph.nodes.filter((node) => node.kind !== 'board'),
    [],
    { initial: false }
  );
  assert.equal(simulation.getNode('boards/m.board.json'), null);
  simulation.step();

  simulation.sync(graph.nodes, graph.edges, { initial: false });
  const restored = simulation.getNode('boards/m.board.json');
  assert.ok(restored !== null);
  assert.equal(restored.x, saved.x);
  assert.equal(restored.y, saved.y);
});
