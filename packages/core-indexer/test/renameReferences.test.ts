import assert from 'node:assert/strict';
import test from 'node:test';
import { planRenameReferences } from '../src/index';
import type { IndexSourceFile } from '../src/index';

function note(path: string, content: string): IndexSourceFile {
  return { path, kind: 'note', content };
}

function boardContent(blocks: unknown[], extra: Record<string, unknown> = {}): string {
  return JSON.stringify(
    {
      id: 'board-1',
      title: 'Mapa',
      width: 1920,
      height: 1080,
      blocks,
      edges: [],
      ...extra
    },
    null,
    2
  );
}

function kanbanContent(cards: Record<string, unknown>, extra: Record<string, unknown> = {}): string {
  return JSON.stringify(
    {
      id: 'kanban-1',
      title: 'Tarefas',
      columns: [{ id: 'col-1', title: 'A fazer', cardIds: Object.keys(cards) }],
      cards,
      ...extra
    },
    null,
    2
  );
}

test('reescreve wikilinks de notas preservando âncora, alias, código e links explícitos', () => {
  const sources = [
    note('notas/antiga.md', 'Corpo sem título.'),
    note(
      'notas/origem.md',
      [
        '# Origem',
        'Curto: [[antiga]] e [[antiga#Secção|apelido]].',
        'Caminho: [[notas/antiga]] e [[antiga.md]].',
        'Código: `[[antiga]]`.',
        'Ambíguo: [[mesmo nome]].',
        'Inexistente: [[nao-existe]].'
      ].join('\n')
    ),
    note('notas/outra.md', '# Outra'),
    note('notas/a.md', '# Mesmo nome'),
    note('notas/b.md', '# Mesmo nome')
  ];

  const plan = planRenameReferences({
    oldPath: 'notas/antiga.md',
    newPath: 'notas/nova.md',
    sources,
    calendarRaw: null
  });

  assert.ok(plan);
  assert.equal(plan.target.changed, false);
  assert.equal(plan.files.length, 1);
  const updated = plan.files[0];
  assert.equal(updated?.path, 'notas/origem.md');
  assert.equal(updated?.referenceEdits, 4);
  assert.equal(
    updated?.content,
    [
      '# Origem',
      'Curto: [[Nova]] e [[Nova#Secção|apelido]].',
      'Caminho: [[notas/nova]] e [[Nova]].',
      'Código: `[[antiga]]`.',
      'Ambíguo: [[mesmo nome]].',
      'Inexistente: [[nao-existe]].'
    ].join('\n')
  );
  assert.equal(plan.referenceEdits, 4);
  assert.equal(plan.filesWithReferenceEdits, 1);
  assert.equal(plan.skipped, 0);
});

test('não altera links curtos por H1 que continuam a resolver para o arquivo renomeado', () => {
  const sources = [
    note('notas/antiga.md', '# Antiga\n\nConteúdo'),
    note('notas/origem.md', '[[Antiga]] e [[notas/antiga]] e [[notas/antiga.md]]')
  ];

  const plan = planRenameReferences({
    oldPath: 'notas/antiga.md',
    newPath: 'notas/nova.md',
    sources,
    calendarRaw: null
  });

  assert.ok(plan);
  assert.equal(plan.files[0]?.referenceEdits, 2);
  assert.equal(plan.files[0]?.content, '[[Antiga]] e [[notas/nova]] e [[notas/nova.md]]');
});

test('cai para caminho quando o novo nome curto fica ambíguo e nunca encurta caminhos explícitos', () => {
  const sources = [
    note('notas/antiga.md', 'Corpo sem título.'),
    note('notas/sub/destino.md', '# Destino'),
    note('notas/origem.md', '[[antiga]] / [[notas/antiga]]')
  ];

  const plan = planRenameReferences({
    oldPath: 'notas/antiga.md',
    newPath: 'notas/destino.md',
    sources,
    calendarRaw: null
  });

  assert.ok(plan);
  assert.equal(plan.files[0]?.content, '[[notas/destino]] / [[notas/destino]]');
  assert.equal(plan.files[0]?.referenceEdits, 2);
});

test('suporta mudança de pasta e preserva o formato do caminho', () => {
  const sources = [
    note('notas/antiga.md', 'Corpo sem título.'),
    note('notas/origem.md', '[[antiga]] / [[notas/antiga]] / [[notas/antiga.md]]')
  ];

  const plan = planRenameReferences({
    oldPath: 'notas/antiga.md',
    newPath: 'notas/sub/nova.md',
    sources,
    calendarRaw: null
  });

  assert.ok(plan);
  assert.equal(
    plan.files[0]?.content,
    '[[Nova]] / [[notas/sub/nova]] / [[notas/sub/nova.md]]'
  );
});

test('atualiza wikilinks e note-ref em boards preservando campos desconhecidos', () => {
  const board = boardContent(
    [
      {
        id: 'b1',
        type: 'text',
        x: 0,
        y: 0,
        w: 100,
        h: 100,
        content: 'Ver [[antiga#h|alias]] e [[notas/antiga]]',
        tags: [],
        custom: 'manter'
      },
      {
        id: 'b2',
        type: 'note-ref',
        x: 0,
        y: 0,
        w: 100,
        h: 100,
        ref: 'notas/antiga.md',
        content: '[[antiga]]',
        tags: [],
        customRef: true
      },
      {
        id: 'b3',
        type: 'image',
        x: 0,
        y: 0,
        w: 100,
        h: 100,
        ref: 'anexos/antiga.md',
        tags: []
      }
    ],
    { customRoot: { keep: true } }
  );

  const plan = planRenameReferences({
    oldPath: 'notas/antiga.md',
    newPath: 'notas/nova.md',
    sources: [note('notas/antiga.md', 'Corpo sem título.'), { path: 'boards/mapa.board.json', kind: 'board', content: board }],
    calendarRaw: null
  });

  assert.ok(plan);
  const updated = JSON.parse(plan.files[0]?.content ?? '{}') as Record<string, any>;
  assert.equal(updated.customRoot.keep, true);
  assert.equal(updated.blocks[0].content, 'Ver [[Nova#h|alias]] e [[notas/nova]]');
  assert.equal(updated.blocks[0].custom, 'manter');
  assert.equal(updated.blocks[1].ref, 'notas/nova.md');
  assert.equal(updated.blocks[1].content, '[[antiga]]');
  assert.equal(updated.blocks[1].customRef, true);
  assert.equal(updated.blocks[2].ref, 'anexos/antiga.md');
  assert.equal(plan.files[0]?.referenceEdits, 3);
});

test('atualiza apenas linkedNote em kanbans e preserva descrição e campos desconhecidos', () => {
  const kanban = kanbanContent(
    {
      c1: {
        id: 'c1',
        title: 'Card',
        description: 'Ver [[antiga]]',
        tags: [],
        checklist: [],
        linkedNote: 'notas/antiga.md',
        custom: 7
      },
      c2: {
        id: 'c2',
        title: 'Sem vínculo',
        description: '',
        tags: [],
        checklist: [],
        linkedNote: 'notas/inexistente.md'
      }
    },
    { customBoard: 'manter' }
  );

  const plan = planRenameReferences({
    oldPath: 'notas/antiga.md',
    newPath: 'notas/nova.md',
    sources: [note('notas/antiga.md', 'Corpo sem título.'), { path: 'boards/tarefas.kanban.json', kind: 'kanban', content: kanban }],
    calendarRaw: null
  });

  assert.ok(plan);
  const updated = JSON.parse(plan.files[0]?.content ?? '{}') as Record<string, any>;
  assert.equal(updated.customBoard, 'manter');
  assert.equal(updated.cards.c1.linkedNote, 'notas/nova.md');
  assert.equal(updated.cards.c1.description, 'Ver [[antiga]]');
  assert.equal(updated.cards.c1.custom, 7);
  assert.equal(updated.cards.c2.linkedNote, 'notas/inexistente.md');
  assert.equal(plan.files[0]?.referenceEdits, 1);
});

test('atualiza task.path de sessões Pomodoro no calendário e ignora JSON inválido', () => {
  const calendar = JSON.stringify(
    {
      version: 1,
      events: [{ id: 'e1', title: 'Evento', date: '2026-12-20', custom: true }],
      pomodoroSessions: [
        {
          id: 'p1',
          date: '2026-12-20',
          completedAt: '2026-12-20T10:00:00.000Z',
          durationMinutes: 25,
          task: { kind: 'note', path: 'notas/antiga.md', label: 'Antiga' },
          customSession: 'manter'
        },
        {
          id: 'p2',
          date: '2026-12-20',
          completedAt: '2026-12-20T11:00:00.000Z',
          durationMinutes: 25,
          task: { kind: 'note', path: 'notas/outra.md', label: 'Outra' }
        },
        {
          id: 'p3',
          date: '2026-12-20',
          completedAt: '2026-12-20T12:00:00.000Z',
          durationMinutes: 25,
          task: null
        }
      ],
      customRoot: 'manter'
    },
    null,
    2
  );

  const plan = planRenameReferences({
    oldPath: 'notas/antiga.md',
    newPath: 'notas/nova.md',
    sources: [
      note('notas/antiga.md', 'Corpo sem título.'),
      note('notas/outra.md', '# Outra')
    ],
    calendarRaw: calendar
  });

  assert.ok(plan);
  assert.equal(plan.calendar?.referenceEdits, 1);
  const updated = JSON.parse(plan.calendar?.raw ?? '{}') as Record<string, any>;
  assert.equal(updated.customRoot, 'manter');
  assert.equal(updated.events[0].custom, true);
  assert.equal(updated.pomodoroSessions[0].task.path, 'notas/nova.md');
  assert.equal(updated.pomodoroSessions[0].task.label, 'Antiga');
  assert.equal(updated.pomodoroSessions[0].customSession, 'manter');
  assert.equal(updated.pomodoroSessions[1].task.path, 'notas/outra.md');
  assert.equal(plan.filesWithReferenceEdits, 1);

  const invalid = planRenameReferences({
    oldPath: 'notas/antiga.md',
    newPath: 'notas/nova.md',
    sources: [note('notas/antiga.md', 'Corpo')],
    calendarRaw: '{ inválido'
  });
  assert.ok(invalid);
  assert.equal(invalid.calendar, null);
  assert.equal(invalid.referenceEdits, 0);
});

test('inclui self-links no conteúdo final do arquivo renomeado sem criar entrada em files', () => {
  const plan = planRenameReferences({
    oldPath: 'notas/antiga.md',
    newPath: 'notas/nova.md',
    sources: [note('notas/antiga.md', 'Corpo\n\n[[antiga]] e [[notas/antiga#topo]]')],
    calendarRaw: null
  });

  assert.ok(plan);
  assert.equal(plan.target.changed, true);
  assert.equal(plan.target.content, 'Corpo\n\n[[Nova]] e [[notas/nova#topo]]');
  assert.equal(plan.target.referenceEdits, 2);
  assert.equal(plan.files.length, 0);
  assert.equal(plan.referenceEdits, 2);
  assert.equal(plan.filesWithReferenceEdits, 1);
});

test('sincroniza title de kanban renomeado e reescreve links que dependiam do título', () => {
  const kanban = kanbanContent({
    c1: {
      id: 'c1',
      title: 'Card',
      description: '',
      tags: [],
      checklist: [],
      linkedNote: null
    }
  });

  const plan = planRenameReferences({
    oldPath: 'boards/tarefas.kanban.json',
    newPath: 'boards/projeto.kanban.json',
    sources: [
      { path: 'boards/tarefas.kanban.json', kind: 'kanban', content: kanban },
      note('notas/indice.md', '# Índice\n\n[[Tarefas]] e [[boards/tarefas.kanban.json]]')
    ],
    calendarRaw: JSON.stringify({
      version: 1,
      events: [],
      pomodoroSessions: [
        {
          id: 'p1',
          date: '2026-12-20',
          completedAt: '2026-12-20T10:00:00.000Z',
          durationMinutes: 25,
          task: { kind: 'kanban-card', path: 'boards/tarefas.kanban.json', cardId: 'c1', label: 'Card' }
        }
      ]
    })
  });

  assert.ok(plan);
  assert.equal(plan.target.changed, true);
  assert.equal(JSON.parse(plan.target.content).title, 'projeto');
  assert.equal(
    plan.files[0]?.content,
    '# Índice\n\n[[projeto]] e [[boards/projeto.kanban.json]]'
  );
  assert.equal(plan.files[0]?.referenceEdits, 2);
  const calendar = JSON.parse(plan.calendar?.raw ?? '{}') as Record<string, any>;
  assert.equal(calendar.pomodoroSessions[0].task.path, 'boards/projeto.kanban.json');
  assert.equal(calendar.pomodoroSessions[0].task.cardId, 'c1');
  assert.equal(plan.filesWithReferenceEdits, 2);
});

test('não altera artefactos inválidos e não os conta como atualizados', () => {
  const invalidBoard = JSON.stringify({ id: 'x', blocks: 'não é lista', unknown: 1 }, null, 2);
  const plan = planRenameReferences({
    oldPath: 'notas/antiga.md',
    newPath: 'notas/nova.md',
    sources: [
      note('notas/antiga.md', 'Corpo'),
      { path: 'boards/quebrado.board.json', kind: 'board', content: invalidBoard }
    ],
    calendarRaw: null
  });

  assert.ok(plan);
  assert.equal(plan.files.length, 0);
  assert.equal(plan.referenceEdits, 0);
});

test('devolve null quando o arquivo de origem não existe no estado recebido', () => {
  assert.equal(
    planRenameReferences({
      oldPath: 'notas/ausente.md',
      newPath: 'notas/nova.md',
      sources: [note('notas/outra.md', '# Outra')],
      calendarRaw: null
    }),
    null
  );
});
