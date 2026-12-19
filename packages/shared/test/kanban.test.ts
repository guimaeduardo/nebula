import assert from 'node:assert/strict';
import test from 'node:test';
import type { KanbanFile } from '../src/artifacts';
import {
  addCard,
  addChecklistItem,
  addColumn,
  applyKanbanMutation,
  deleteCard,
  deleteColumn,
  moveCard,
  moveColumn,
  removeChecklistItem,
  renameColumn,
  toggleChecklistItem,
  updateCard
} from '../src/kanban';

function baseKanban(): KanbanFile {
  return {
    id: 'kanban-1',
    title: 'Tarefas',
    columns: [
      { id: 'col-todo', title: 'A fazer', cardIds: ['card-1', 'card-2'] },
      { id: 'col-done', title: 'Feito', cardIds: [] }
    ],
    cards: {
      'card-1': {
        id: 'card-1',
        title: 'Um',
        description: 'Ver [[Nota]]',
        tags: ['infra'],
        checklist: [{ id: 'c1', text: 'Passo', done: false }]
      },
      'card-2': {
        id: 'card-2',
        title: 'Dois',
        description: '',
        tags: [],
        checklist: []
      }
    }
  };
}

test('colunas: adicionar, renomear, reordenar e excluir em cascata', () => {
  const withColumn = addColumn(baseKanban(), '  Revisão  ');
  assert.ok(withColumn);
  assert.equal(withColumn.kanban.columns.length, 3);
  const addedId = withColumn.columnId;

  const renamed = renameColumn(withColumn.kanban, addedId, 'Aprovado');
  assert.equal(renamed.columns.find((column) => column.id === addedId)?.title, 'Aprovado');
  assert.equal(renameColumn(renamed, addedId, '   '), renamed);

  const moved = moveColumn(renamed, addedId, 'col-todo');
  assert.deepEqual(
    moved.columns.map((column) => column.id),
    [addedId, 'col-todo', 'col-done']
  );
  assert.deepEqual(
    moveColumn(moved, addedId, null).columns.map((column) => column.id),
    ['col-todo', 'col-done', addedId]
  );
  assert.equal(moveColumn(moved, addedId, addedId), moved);

  const deleted = deleteColumn(baseKanban(), 'col-todo');
  assert.deepEqual(
    deleted.columns.map((column) => column.id),
    ['col-done']
  );
  assert.deepEqual(Object.keys(deleted.cards), []);
});

test('excluir coluna mantém cards ainda referenciados noutra coluna', () => {
  const shared = baseKanban();
  shared.columns[1] = { id: 'col-done', title: 'Feito', cardIds: ['card-2'] };
  const deleted = deleteColumn(shared, 'col-todo');
  assert.deepEqual(Object.keys(deleted.cards), ['card-2']);
});

test('cards: criar, editar campos opcionais e excluir', () => {
  const created = addCard(baseKanban(), 'col-todo', '  Novo card  ');
  assert.ok(created);
  assert.deepEqual(created.kanban.columns[0]?.cardIds, ['card-1', 'card-2', created.cardId]);
  assert.equal(created.kanban.cards[created.cardId]?.title, 'Novo card');
  assert.equal(addCard(baseKanban(), 'col-todo', '   '), null);
  assert.equal(addCard(baseKanban(), 'inexistente', 'X'), null);

  const updated = updateCard(baseKanban(), 'card-1', {
    title: 'Um atualizado',
    description: 'Texto #tag [[Outra]]',
    tags: ['#Infra', 'Infra', 'inválida com espaço', 'novo'],
    dueDate: '2026-12-20',
    linkedNote: 'notas/um.md',
    checklist: [{ id: 'c1', text: 'Passo', done: false }]
  });
  const card = updated.cards['card-1'];
  assert.equal(card?.title, 'Um atualizado');
  assert.deepEqual(card?.tags, ['infra', 'novo']);
  assert.equal(card?.dueDate, '2026-12-20');
  assert.equal(card?.linkedNote, 'notas/um.md');

  const cleared = updateCard(updated, 'card-1', {
    dueDate: null,
    linkedNote: '   ',
    title: '   '
  });
  assert.equal(cleared.cards['card-1']?.dueDate, undefined);
  assert.equal(cleared.cards['card-1']?.linkedNote, undefined);
  assert.equal(cleared.cards['card-1']?.title, 'Um atualizado');

  const deleted = deleteCard(updated, 'card-1');
  assert.equal(deleted.cards['card-1'], undefined);
  assert.deepEqual(deleted.columns[0]?.cardIds, ['card-2']);
});

test('mover card entre colunas e reordenar na mesma coluna', () => {
  const cross = moveCard(baseKanban(), 'card-1', 'col-done', null);
  assert.deepEqual(cross.columns[0]?.cardIds, ['card-2']);
  assert.deepEqual(cross.columns[1]?.cardIds, ['card-1']);

  const before = moveCard(baseKanban(), 'card-2', 'col-todo', 'card-1');
  assert.deepEqual(before.columns[0]?.cardIds, ['card-2', 'card-1']);

  const end = moveCard(baseKanban(), 'card-1', 'col-todo', null);
  assert.deepEqual(end.columns[0]?.cardIds, ['card-2', 'card-1']);

  assert.equal(moveCard(baseKanban(), 'nao-existe', 'col-done', null).columns[1]?.cardIds.length, 0);
  assert.deepEqual(
    moveCard(baseKanban(), 'card-1', 'col-inexistente', null).columns[0]?.cardIds,
    ['card-1', 'card-2']
  );
});

test('checklist: adicionar, alternar e remover', () => {
  const added = addChecklistItem(baseKanban(), 'card-2', '  Fazer algo  ');
  assert.ok(added);
  assert.equal(added.kanban.cards['card-2']?.checklist[0]?.text, 'Fazer algo');
  assert.equal(addChecklistItem(baseKanban(), 'card-2', '   '), null);

  const toggled = toggleChecklistItem(added.kanban, 'card-2', added.itemId);
  assert.equal(toggled.cards['card-2']?.checklist[0]?.done, true);

  const removed = removeChecklistItem(toggled, 'card-2', added.itemId);
  assert.deepEqual(removed.cards['card-2']?.checklist, []);
});

test('applyKanbanMutation preserva campos desconhecidos e rejeita JSON/schema inválidos', () => {
  const raw = JSON.stringify(
    {
      id: 'kanban-1',
      title: 'Tarefas',
      extraRoot: { future: true },
      columns: [
        { id: 'col-todo', title: 'A fazer', cardIds: ['card-1'], extraColumn: 42 }
      ],
      cards: {
        'card-1': {
          id: 'card-1',
          title: 'Um',
          description: 'Ver [[Nota]]',
          tags: ['infra'],
          checklist: [{ id: 'c1', text: 'Passo', done: false, extraItem: 'x' }],
          extraCard: 'mantido'
        }
      }
    },
    null,
    2
  );

  const nextRaw = applyKanbanMutation(raw, (kanban) =>
    updateCard(kanban, 'card-1', { description: 'Novo #tag', dueDate: '2026-12-20' })
  );
  assert.ok(nextRaw);
  const parsed = JSON.parse(nextRaw) as Record<string, any>;
  assert.deepEqual(parsed.extraRoot, { future: true });
  assert.equal(parsed.columns[0].extraColumn, 42);
  assert.equal(parsed.cards['card-1'].extraCard, 'mantido');
  assert.equal(parsed.cards['card-1'].checklist[0].extraItem, 'x');
  assert.equal(parsed.cards['card-1'].description, 'Novo #tag');
  assert.equal(parsed.cards['card-1'].dueDate, '2026-12-20');
  assert.ok(nextRaw.endsWith('\n'));
  assert.equal(parsed.hidden, undefined);

  const withoutOptional = applyKanbanMutation(nextRaw, (kanban) =>
    updateCard(kanban, 'card-1', { dueDate: null })
  );
  assert.ok(withoutOptional);
  assert.equal('dueDate' in (JSON.parse(withoutOptional) as Record<string, any>).cards['card-1'], false);

  assert.equal(applyKanbanMutation('{ não é json', (kanban) => kanban), null);
  assert.equal(applyKanbanMutation('{"id":"x"}', (kanban) => kanban), null);
  assert.equal(applyKanbanMutation(raw, () => ({ ...baseKanban(), id: '' })), null);
});
