import assert from 'node:assert/strict';
import test from 'node:test';
import { buildProjectGraph, ProjectIndex, type IndexSourceFile } from '../src/index';

function boardWithBlocks(blocks: unknown[]): string {
  return JSON.stringify({
    id: 'board-1',
    title: 'Mapa',
    width: 1920,
    height: 1080,
    blocks,
    edges: []
  });
}

function kanbanWithCard(linkedNote: string): string {
  return JSON.stringify({
    id: 'kanban-1',
    title: 'Tarefas',
    columns: [{ id: 'col-1', title: 'A fazer', cardIds: ['card-1'] }],
    cards: {
      'card-1': {
        id: 'card-1',
        title: 'Preparar backup',
        description: '',
        tags: ['infra'],
        checklist: [],
        linkedNote
      }
    }
  });
}

const sources: IndexSourceFile[] = [
  {
    path: 'notas/a.md',
    kind: 'note',
    content: '# A\n\n[[B]] e [[B]] e [[A]] e [[Inexistente]]. #planeamento'
  },
  {
    path: 'notas/b.md',
    kind: 'note',
    content: '# B\n\n[[A]]'
  },
  {
    path: 'notas/orfa.md',
    kind: 'note',
    content: '# Órfã\n\nSem links.'
  },
  {
    path: 'boards/tarefas.kanban.json',
    kind: 'kanban',
    content: kanbanWithCard('notas/a.md')
  },
  {
    path: 'boards/mapa.board.json',
    kind: 'board',
    content: boardWithBlocks([
      {
        id: 'texto',
        type: 'text',
        x: 0,
        y: 0,
        w: 200,
        h: 100,
        content: '[[A]] #mapa',
        tags: []
      },
      {
        id: 'ref-a',
        type: 'note-ref',
        x: 240,
        y: 0,
        w: 200,
        h: 100,
        ref: 'notas/a.md',
        tags: []
      },
      {
        id: 'ref-b',
        type: 'note-ref',
        x: 480,
        y: 0,
        w: 200,
        h: 100,
        ref: 'notas/b.md',
        tags: []
      },
      {
        id: 'ref-ausente',
        type: 'note-ref',
        x: 720,
        y: 0,
        w: 200,
        h: 100,
        ref: 'notas/nao-existe.md',
        tags: []
      }
    ])
  }
];

test('deriva grafo com wikilinks, note-ref e linkedNote agregados por par', () => {
  const graph = new ProjectIndex(sources).getSnapshot().graph;
  const byPath = new Map(graph.nodes.map((node) => [node.path, node]));
  const edges = new Map(graph.edges.map((edge) => [`${edge.a} -> ${edge.b}`, edge]));

  assert.deepEqual(
    graph.nodes.map((node) => [node.path, node.kind, node.degree]),
    [
      ['boards/mapa.board.json', 'board', 2],
      ['boards/tarefas.kanban.json', 'kanban', 1],
      ['notas/a.md', 'note', 3],
      ['notas/b.md', 'note', 2],
      ['notas/orfa.md', 'note', 0]
    ]
  );
  assert.deepEqual(byPath.get('notas/a.md')?.tags, ['planeamento']);
  assert.deepEqual(byPath.get('boards/mapa.board.json')?.tags, ['mapa']);
  assert.deepEqual(byPath.get('boards/tarefas.kanban.json')?.tags, ['infra']);

  assert.deepEqual(edges.get('notas/a.md -> notas/b.md'), {
    id: JSON.stringify(['notas/a.md', 'notas/b.md']),
    a: 'notas/a.md',
    b: 'notas/b.md',
    kinds: ['wikilink'],
    count: 3
  });
  assert.deepEqual(edges.get('boards/mapa.board.json -> notas/a.md'), {
    id: JSON.stringify(['boards/mapa.board.json', 'notas/a.md']),
    a: 'boards/mapa.board.json',
    b: 'notas/a.md',
    kinds: ['wikilink', 'note-ref'],
    count: 2
  });
  assert.deepEqual(edges.get('boards/mapa.board.json -> notas/b.md')?.kinds, ['note-ref']);
  assert.deepEqual(edges.get('boards/tarefas.kanban.json -> notas/a.md'), {
    id: JSON.stringify(['boards/tarefas.kanban.json', 'notas/a.md']),
    a: 'boards/tarefas.kanban.json',
    b: 'notas/a.md',
    kinds: ['linked-note'],
    count: 1
  });
  assert.equal(edges.size, 4);
});

test('referências estruturais do grafo não alteram outgoing nem backlinks do índice', () => {
  const snapshot = new ProjectIndex(sources).getSnapshot();
  const board = snapshot.files.find((file) => file.path === 'boards/mapa.board.json');
  const kanban = snapshot.files.find((file) => file.path === 'boards/tarefas.kanban.json');

  assert.deepEqual(
    board?.outgoing.map((link) => link.targetPath),
    ['notas/a.md']
  );
  assert.deepEqual(kanban?.outgoing, []);
  assert.equal(
    snapshot.files
      .find((file) => file.path === 'notas/b.md')
      ?.backlinks.some((backlink) => backlink.sourcePath === 'boards/mapa.board.json'),
    false
  );
});

test('atualiza o grafo quando ficheiros são adicionados ou removidos', () => {
  const index = new ProjectIndex(sources);
  const linked = index.upsertFile({
    path: 'notas/c.md',
    kind: 'note',
    content: '# C\n\n[[Órfã]]'
  });
  const orphanBefore = linked.graph.nodes.find((node) => node.path === 'notas/orfa.md');
  assert.equal(orphanBefore?.degree, 1);
  assert.ok(linked.graph.edges.some((edge) => edge.a === 'notas/c.md' && edge.b === 'notas/orfa.md'));

  const removed = index.removeFile('notas/b.md');
  assert.equal(removed.graph.nodes.some((node) => node.path === 'notas/b.md'), false);
  assert.equal(
    removed.graph.edges.some((edge) => edge.a === 'notas/b.md' || edge.b === 'notas/b.md'),
    false
  );
  const a = removed.graph.nodes.find((node) => node.path === 'notas/a.md');
  assert.equal(a?.degree, 2);
});

test('buildProjectGraph ignora auto-referências e destinos desconhecidos', () => {
  const graph = buildProjectGraph(
    [
      { path: 'notas/a.md', title: 'A', kind: 'note', tags: [] },
      { path: 'notas/b.md', title: 'B', kind: 'note', tags: [] }
    ],
    [
      { sourcePath: 'notas/a.md', targetPath: 'notas/a.md', kind: 'wikilink' },
      { sourcePath: 'notas/a.md', targetPath: 'notas/b.md', kind: 'wikilink' },
      { sourcePath: 'notas/a.md', targetPath: 'notas/fora.md', kind: 'wikilink' },
      { sourcePath: 'notas/b.md', targetPath: 'notas/a.md', kind: 'linked-note' }
    ]
  );

  assert.deepEqual(
    graph.edges.map((edge) => [edge.a, edge.b, edge.kinds, edge.count]),
    [['notas/a.md', 'notas/b.md', ['wikilink', 'linked-note'], 2]]
  );
});
