import assert from 'node:assert/strict';
import test from 'node:test';
import {
  composeFileNameForKind,
  composeFileNameForRename,
  fileSuffixForKind,
  isValidFileName,
  normalizeFileBaseName,
  splitFileNameForRename,
  updateContentForFileRename
} from '../src/fileNames';

test('separa nome-base e extensão preservando a grafia original', () => {
  assert.deepEqual(splitFileNameForRename('ideia.md', 'note'), {
    baseName: 'ideia',
    suffix: '.md'
  });
  assert.deepEqual(splitFileNameForRename('ideia.MD', 'note'), {
    baseName: 'ideia',
    suffix: '.MD'
  });
  assert.deepEqual(splitFileNameForRename('tarefas.kanban.json', 'kanban'), {
    baseName: 'tarefas',
    suffix: '.kanban.json'
  });
  assert.deepEqual(splitFileNameForRename('tarefas.KANBAN.JSON', 'kanban'), {
    baseName: 'tarefas',
    suffix: '.KANBAN.JSON'
  });
  assert.deepEqual(splitFileNameForRename('mapa.board.json', 'board'), {
    baseName: 'mapa',
    suffix: '.board.json'
  });
  assert.equal(splitFileNameForRename('mapa.kanban.json', 'board'), null);
  assert.equal(splitFileNameForRename('ideia.txt', 'note'), null);
});

test('compõe o novo nome preservando a extensão e rejeita nomes inválidos', () => {
  const parts = splitFileNameForRename('tarefas.kanban.json', 'kanban');
  assert.ok(parts);
  assert.equal(composeFileNameForRename(parts, '  backlog  '), 'backlog.kanban.json');
  assert.equal(composeFileNameForRename(parts, ''), null);
  assert.equal(composeFileNameForRename(parts, '   '), null);
  assert.equal(composeFileNameForRename(parts, '.'), null);
  assert.equal(composeFileNameForRename(parts, '..'), null);
  assert.equal(composeFileNameForRename(parts, 'pasta/novo'), null);
  assert.equal(composeFileNameForRename(parts, 'pasta\\novo'), null);
  assert.equal(composeFileNameForRename(parts, 'nome. '), null);
  assert.equal(composeFileNameForRename(parts, 'nome:inválido'), null);
  assert.equal(composeFileNameForRename(parts, 'a\u0000b'), null);
});

test('compõe nomes canônicos para novos arquivos por tipo', () => {
  assert.equal(fileSuffixForKind('note'), '.md');
  assert.equal(fileSuffixForKind('kanban'), '.kanban.json');
  assert.equal(fileSuffixForKind('board'), '.board.json');
  assert.equal(composeFileNameForKind('note', '  Reunião  '), 'Reunião.md');
  assert.equal(composeFileNameForKind('kanban', 'Backlog'), 'Backlog.kanban.json');
  assert.equal(composeFileNameForKind('board', 'Mapa'), 'Mapa.board.json');
  assert.equal(composeFileNameForKind('note', '   '), null);
  assert.equal(composeFileNameForKind('kanban', 'pasta/novo'), null);
  assert.equal(composeFileNameForKind('board', 'nome:inválido'), null);
});

test('valida um nome de arquivo completo e normaliza o nome-base', () => {
  assert.equal(isValidFileName('backlog.kanban.json'), true);
  assert.equal(isValidFileName('backlog.md'), true);
  assert.equal(isValidFileName(''), false);
  assert.equal(isValidFileName(' backlog.md '), false);
  assert.equal(isValidFileName('pasta/backlog.md'), false);
  assert.equal(isValidFileName('..'), false);
  assert.equal(isValidFileName('backlog.'), false);
  assert.equal(isValidFileName(`${'a'.repeat(256)}.md`), false);
  assert.equal(normalizeFileBaseName('  Meu arquivo  '), 'Meu arquivo');
  assert.equal(normalizeFileBaseName('  '), null);
});

test('rejeita nomes de dispositivo reservados do Windows inclusive com extensão', () => {
  for (const reserved of ['CON', 'con.md', 'PRN.txt', 'aux', 'NUL.md', 'COM1.md', 'com9', 'LPT1.txt', 'lpt9.md']) {
    assert.equal(isValidFileName(reserved), false, `isValidFileName(${reserved})`);
    assert.equal(normalizeFileBaseName(reserved), null, `normalizeFileBaseName(${reserved})`);
  }
  assert.equal(composeFileNameForKind('note', 'CON'), null);
  assert.equal(composeFileNameForKind('note', 'console'), 'console.md');
});

test('atualiza o title de kanban e board preservando os demais campos', () => {
  const kanban = {
    id: 'k1',
    title: 'Novo Kanban',
    columns: [{ id: 'col-1', title: 'A fazer', cardIds: ['card-1'] }],
    cards: {
      'card-1': {
        id: 'card-1',
        title: 'Card',
        description: 'Texto',
        tags: ['infra'],
        checklist: [{ id: 'c1', text: 'Item', done: false }],
        linkedNote: 'notas/ideia.md',
        extra: { preservado: true }
      }
    },
    versaoPersonalizada: 2
  };
  const updatedKanban = updateContentForFileRename(
    `${JSON.stringify(kanban, null, 4)}\n`,
    'kanban',
    'backlog'
  );
  assert.equal(updatedKanban.changed, true);
  assert.deepEqual(JSON.parse(updatedKanban.content), { ...kanban, title: 'backlog' });
  assert.ok(updatedKanban.content.endsWith('\n'));

  const board = {
    id: 'b1',
    title: 'Mapa antigo',
    width: 1920,
    height: 1080,
    blocks: [{ id: 'blk-1', type: 'text', x: 1, y: 2, w: 3, h: 4, content: 'Oi', tags: [] }],
    edges: [{ id: 'e1', from: 'blk-1', to: 'blk-2', label: 'seta' }],
    campoExtra: ['a', 'b']
  };
  const updatedBoard = updateContentForFileRename(
    JSON.stringify(board),
    'board',
    'novo-mapa'
  );
  assert.equal(updatedBoard.changed, true);
  assert.deepEqual(JSON.parse(updatedBoard.content), { ...board, title: 'novo-mapa' });

  const alreadyNamed = updateContentForFileRename(updatedBoard.content, 'board', 'novo-mapa');
  assert.equal(alreadyNamed.changed, false);
  assert.equal(alreadyNamed.content, updatedBoard.content);
});

test('não altera o conteúdo de notas nem JSON inválido durante o rename', () => {
  const note = '# Título próprio\n\nCorpo da nota.\n';
  const noteResult = updateContentForFileRename(note, 'note', 'novo-nome');
  assert.deepEqual(noteResult, { content: note, changed: false });

  for (const invalid of ['{ inválido', '[]', '"texto"', 'null']) {
    const result = updateContentForFileRename(invalid, 'kanban', 'backlog');
    assert.deepEqual(result, { content: invalid, changed: false });
  }
});
