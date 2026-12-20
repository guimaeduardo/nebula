import assert from 'node:assert/strict';
import test from 'node:test';
import { ProjectIndex, type IndexSourceFile } from '../src/index';

const notes: IndexSourceFile[] = [
  {
    path: 'notas/bem-vindo.md',
    kind: 'note',
    content: '# Bem-vindo\n\nComece por [[Como organizar]] e veja [[boards/tarefas]]. #nebula'
  },
  {
    path: 'notas/como-organizar.md',
    kind: 'note',
    content:
      '# Como organizar\n\nVolte ao [[bem-vindo]] e consulte [[Inexistente]]. #organizacao #Nebula'
  },
  {
    path: 'notas/duplicada.md',
    kind: 'note',
    content: '# Mesmo nome\n\nSem links.'
  },
  {
    path: 'notas/sub/mesmo-nome.md',
    kind: 'note',
    content: '# Mesmo nome\n\nOutro ficheiro.'
  }
];

const artifacts: IndexSourceFile[] = [
  {
    path: 'boards/tarefas.kanban.json',
    kind: 'kanban',
    content: JSON.stringify({
      id: 'kanban-1',
      title: 'Tarefas',
      columns: [{ id: 'col-1', title: 'A fazer', cardIds: ['card-1'] }],
      cards: {
        'card-1': {
          id: 'card-1',
          title: 'Configurar backup',
          description: 'Ver [[Como organizar]] e #infra',
          tags: ['#Nebula']
        }
      }
    })
  },
  {
    path: 'boards/mapa.board.json',
    kind: 'board',
    content: JSON.stringify({
      id: 'board-1',
      title: 'Mapa',
      width: 1920,
      height: 1080,
      blocks: [
        {
          id: 'b1',
          type: 'text',
          x: 0,
          y: 0,
          w: 100,
          h: 100,
          content: 'Ideia [[Bem-vindo]] #mvp',
          tags: ['planeamento']
        }
      ],
      edges: []
    })
  },
  {
    path: 'boards/quebrado.kanban.json',
    kind: 'kanban',
    content: '{ não é json'
  }
];

test('resolve links por caminho, título e nome-base e distingue ambíguos', () => {
  const index = new ProjectIndex(notes);
  const byPath = new Map(index.getSnapshot().files.map((file) => [file.path, file]));

  const welcomeOutgoing = byPath.get('notas/bem-vindo.md')?.outgoing ?? [];
  assert.deepEqual(
    welcomeOutgoing.map((link) => [link.target, link.status, link.targetPath]),
    [
      ['Como organizar', 'resolved', 'notas/como-organizar.md'],
      ['boards/tarefas', 'unresolved', null]
    ]
  );

  const organizeOutgoing = byPath.get('notas/como-organizar.md')?.outgoing ?? [];
  assert.equal(organizeOutgoing[0]?.status, 'resolved');
  assert.equal(organizeOutgoing[0]?.targetPath, 'notas/bem-vindo.md');
  assert.equal(organizeOutgoing[1]?.status, 'unresolved');

  const updated = index.upsertFile({
    path: 'notas/ambiguo.md',
    kind: 'note',
    content: '# Ambíguo\n\n[[Mesmo nome]]'
  });
  const ambiguous = updated.files.find((file) => file.path === 'notas/ambiguo.md')?.outgoing[0];
  assert.equal(ambiguous?.status, 'ambiguous');
  assert.deepEqual(ambiguous?.candidates, ['notas/duplicada.md', 'notas/sub/mesmo-nome.md']);
});

test('resolve caminhos explícitos e nomes-base de notas, kanbans e boards', () => {
  const index = new ProjectIndex([
    ...notes,
    ...artifacts,
    {
      path: 'notas/atalhos.md',
      kind: 'note',
      content: [
        '# Atalhos',
        '[[boards/tarefas]]',
        '[[boards/mapa.board.json]]',
        '[[notas/bem-vindo.md]]',
        '[[notas/bem-vindo]]',
        '[[bem-vindo]]',
        '[[../fora]]'
      ].join('\n')
    }
  ]);

  const links = index
    .getSnapshot()
    .files.find((file) => file.path === 'notas/atalhos.md')?.outgoing;
  assert.deepEqual(
    links?.map((link) => [link.target, link.status, link.targetPath]),
    [
      ['boards/tarefas', 'resolved', 'boards/tarefas.kanban.json'],
      ['boards/mapa.board.json', 'resolved', 'boards/mapa.board.json'],
      ['notas/bem-vindo.md', 'resolved', 'notas/bem-vindo.md'],
      ['notas/bem-vindo', 'resolved', 'notas/bem-vindo.md'],
      ['bem-vindo', 'resolved', 'notas/bem-vindo.md'],
      ['../fora', 'unresolved', null]
    ]
  );
});

test('constrói backlinks com trecho mesmo quando a origem vem depois do destino', () => {
  const index = new ProjectIndex(notes);
  const organize = index.getSnapshot().files.find((file) => file.path === 'notas/como-organizar.md');

  assert.deepEqual(
    organize?.backlinks.map((backlink) => backlink.sourcePath),
    ['notas/bem-vindo.md']
  );
  assert.match(organize?.backlinks[0]?.excerpt ?? '', /Comece por \[\[Como organizar\]\]/);
});

test('agrega tags de notas, kanban e board e remove duplicados por ficheiro', () => {
  const index = new ProjectIndex([...notes, ...artifacts]);
  const snapshot = index.getSnapshot();
  const tags = new Map(snapshot.tags.map((tag) => [tag.tag, tag]));

  assert.deepEqual(tags.get('nebula')?.filePaths, [
    'boards/tarefas.kanban.json',
    'notas/bem-vindo.md',
    'notas/como-organizar.md'
  ]);
  assert.equal(tags.get('nebula')?.count, 3);
  assert.deepEqual(tags.get('infra')?.filePaths, ['boards/tarefas.kanban.json']);
  assert.deepEqual(tags.get('planeamento')?.filePaths, ['boards/mapa.board.json']);
  assert.ok(tags.has('mvp'));
});

test('indexa links e tags de campos JSON com contexto e backlinks', () => {
  const index = new ProjectIndex([...notes, ...artifacts]);
  const snapshot = index.getSnapshot();

  const kanban = snapshot.files.find((file) => file.path === 'boards/tarefas.kanban.json');
  assert.equal(kanban?.title, 'Tarefas');
  assert.deepEqual(
    kanban?.outgoing.map((link) => [link.target, link.context, link.status]),
    [['Como organizar', 'Card “Configurar backup” · descrição', 'resolved']]
  );

  const organize = snapshot.files.find((file) => file.path === 'notas/como-organizar.md');
  const fromKanban = organize?.backlinks.find(
    (backlink) => backlink.sourcePath === 'boards/tarefas.kanban.json'
  );
  assert.equal(fromKanban?.context, 'Card “Configurar backup” · descrição');
  assert.match(fromKanban?.excerpt ?? '', /Ver \[\[Como organizar\]\] e #infra/);

  const welcome = snapshot.files.find((file) => file.path === 'notas/bem-vindo.md');
  assert.ok(
    welcome?.backlinks.some(
      (backlink) => backlink.sourcePath === 'boards/mapa.board.json' && backlink.context === 'Bloco b1'
    )
  );
});

test('JSON inválido não quebra o índice e mantém o ficheiro com erro', () => {
  const index = new ProjectIndex([...notes, ...artifacts]);
  const broken = index.getSnapshot().files.find(
    (file) => file.path === 'boards/quebrado.kanban.json'
  );
  assert.equal(broken?.issue?.code, 'invalid_json');
  assert.equal(broken?.title, 'Quebrado');
  assert.deepEqual(broken?.outgoing, []);
});

test('índice deriva entradas de calendário de notas diárias e cards com dueDate válido', () => {
  const index = new ProjectIndex([
    {
      path: 'notas/2026-12-19.md',
      kind: 'note',
      content: '# Sexta-feira\n\n#pessoal'
    },
    {
      path: 'notas/2026-02-30.md',
      kind: 'note',
      content: '# Data impossível'
    },
    {
      path: 'notas/sub/2026-12-20.md',
      kind: 'note',
      content: '# Fora da convenção'
    },
    {
      path: 'boards/tarefas.kanban.json',
      kind: 'kanban',
      content: JSON.stringify({
        id: 'kanban-1',
        title: 'Tarefas',
        columns: [{ id: 'col-1', title: 'A fazer', cardIds: ['card-1', 'card-2'] }],
        cards: {
          'card-1': {
            id: 'card-1',
            title: 'Entregar relatório',
            description: '',
            tags: ['Trabalho'],
            checklist: [],
            dueDate: '2026-12-20'
          },
          'card-2': {
            id: 'card-2',
            title: 'Data inválida',
            description: '',
            tags: [],
            checklist: [],
            dueDate: '20/12/2026'
          }
        }
      })
    }
  ]);

  const entries = index.getSnapshot().calendarEntries;
  assert.deepEqual(
    entries.map((entry) => [entry.date, entry.kind, entry.sourcePath, entry.cardId, entry.title]),
    [
      ['2026-12-19', 'note', 'notas/2026-12-19.md', null, 'Sexta-feira'],
      ['2026-12-20', 'kanban-card', 'boards/tarefas.kanban.json', 'card-1', 'Entregar relatório']
    ]
  );
  assert.deepEqual(entries[0]?.tags, ['pessoal']);
  assert.deepEqual(entries[1]?.tags, ['trabalho']);

  const updated = index.upsertFile({
    path: 'notas/2026-12-19.md',
    kind: 'note',
    content: '# Sexta-feira atualizada'
  });
  assert.equal(
    updated.calendarEntries.find((entry) => entry.kind === 'note')?.title,
    'Sexta-feira atualizada'
  );
  const removed = index.removeFile('boards/tarefas.kanban.json');
  assert.deepEqual(removed.calendarEntries.map((entry) => entry.kind), ['note']);
});

test('upsert e remove actualizam links, backlinks e tags', () => {
  const index = new ProjectIndex(notes);
  const linked = index.upsertFile({
    path: 'notas/nova.md',
    kind: 'note',
    content: '# Nova\n\nLiga a [[Como organizar]] com #nova-tag.'
  });

  const organize = linked.files.find((file) => file.path === 'notas/como-organizar.md');
  assert.ok(organize?.backlinks.some((backlink) => backlink.sourcePath === 'notas/nova.md'));
  assert.ok(linked.tags.some((tag) => tag.tag === 'nova-tag'));

  const removed = index.removeFile('notas/nova.md');
  assert.equal(removed.files.some((file) => file.path === 'notas/nova.md'), false);
  assert.equal(removed.tags.some((tag) => tag.tag === 'nova-tag'), false);
  const organizeAfter = removed.files.find((file) => file.path === 'notas/como-organizar.md');
  assert.equal(
    organizeAfter?.backlinks.some((backlink) => backlink.sourcePath === 'notas/nova.md'),
    false
  );
});

test('applyChanges remove e insere arquivos numa única atualização do snapshot', () => {
  const index = new ProjectIndex(notes);
  const updated = index.applyChanges({
    remove: ['notas/bem-vindo.md'],
    upsert: [
      {
        path: 'notas/boas-vindas.md',
        kind: 'note',
        content: '# Boas-vindas\n\nVolte a [[Como organizar]].'
      }
    ]
  });

  assert.equal(updated.files.some((file) => file.path === 'notas/bem-vindo.md'), false);
  const welcome = updated.files.find((file) => file.path === 'notas/boas-vindas.md');
  assert.equal(welcome?.outgoing[0]?.targetPath, 'notas/como-organizar.md');
  const organize = updated.files.find((file) => file.path === 'notas/como-organizar.md');
  assert.equal(
    organize?.backlinks.some((backlink) => backlink.sourcePath === 'notas/boas-vindas.md'),
    true
  );
  assert.equal(updated.graph.nodes.some((node) => node.path === 'notas/boas-vindas.md'), true);
});
