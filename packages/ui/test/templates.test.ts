import assert from 'node:assert/strict';
import test from 'node:test';
import { ProjectIndex, type IndexSourceFile } from '@nebula/core-indexer';
import { parseBoardFile, parseKanbanFile } from '@nebula/shared';
import {
  EMPTY_NOTE_CONTENT,
  buildExampleSeedFiles,
  buildNewArtifact,
  createEmptyBoard,
  createEmptyKanban,
  getEmptyNoteContent
} from '../src/lib/workspace/templates.ts';

function sourceKind(filePath: string): IndexSourceFile['kind'] {
  if (filePath.endsWith('.kanban.json')) {
    return 'kanban';
  }
  if (filePath.endsWith('.board.json')) {
    return 'board';
  }
  return 'note';
}

test('seed padrão continua em pt-BR quando o locale é omitido', () => {
  const defaults = buildExampleSeedFiles();
  assert.deepEqual(defaults, buildExampleSeedFiles('pt-BR'));
  assert.deepEqual(
    defaults.map((file) => file.path),
    [
      'notas/bem-vindo.md',
      'notas/como-organizar.md',
      'notas/primeiros-passos.md',
      'boards/tarefas.kanban.json',
      'boards/mapa.board.json'
    ]
  );
  assert.match(defaults[0]?.content ?? '', /^# Bem-vindo ao Nebula/m);
  assert.equal(EMPTY_NOTE_CONTENT, '# Nova nota\n\n');
  assert.equal(getEmptyNoteContent(), EMPTY_NOTE_CONTENT);
});

test('seed em inglês traduz notas, Kanban e Board e mantém wikilinks resolvidos', () => {
  const files = buildExampleSeedFiles('en');
  assert.deepEqual(
    files.map((file) => file.path),
    [
      'notas/welcome.md',
      'notas/how-to-organize.md',
      'notas/getting-started.md',
      'boards/tasks.kanban.json',
      'boards/idea-map.board.json'
    ]
  );

  const welcome = files[0]?.content ?? '';
  const gettingStarted = files[2]?.content ?? '';
  const kanbanRaw = files[3]?.content ?? '';
  const boardRaw = files[4]?.content ?? '';
  assert.match(welcome, /^# Welcome to Nebula/m);
  assert.match(gettingStarted, /^# Getting started/m);
  assert.doesNotMatch(
    files.map((file) => file.content).join('\n'),
    /Bem-vindo|Primeiros passos|Como organizar|Mapa de Ideias|Tarefas do Projeto|A fazer/
  );

  const kanban = parseKanbanFile(JSON.parse(kanbanRaw));
  assert.ok(kanban);
  assert.equal(kanban.title, 'Project tasks');
  assert.deepEqual(
    kanban.columns.map((column) => column.title),
    ['To do', 'Done']
  );

  const board = parseBoardFile(JSON.parse(boardRaw));
  assert.ok(board);
  assert.equal(board.title, 'Idea map');
  assert.ok(
    board.blocks.some(
      (block) => block.type === 'note-ref' && block.ref === 'notas/how-to-organize.md'
    )
  );

  const sources: IndexSourceFile[] = files.map((file) => ({
    path: file.path,
    kind: sourceKind(file.path),
    content: file.content
  }));
  const snapshot = new ProjectIndex(sources).getSnapshot();
  const unresolved = snapshot.files.flatMap((file) =>
    file.outgoing
      .filter((link) => link.status !== 'resolved')
      .map((link) => `${file.path} -> ${link.target}`)
  );
  assert.deepEqual(unresolved, []);
});

test('novos artefatos usam nomes e conteúdo padrão do locale', () => {
  const enNote = buildNewArtifact('note', [], 'en');
  assert.equal(enNote.path, 'notas/new-note.md');
  assert.equal(enNote.content, '# New note\n\n');

  const enKanban = buildNewArtifact('kanban', [], 'en');
  assert.equal(enKanban.path, 'boards/new-kanban.kanban.json');
  const parsedKanban = parseKanbanFile(JSON.parse(enKanban.content));
  assert.ok(parsedKanban);
  assert.equal(parsedKanban.title, 'New Kanban');
  assert.equal(parsedKanban.columns[0]?.id, 'col-todo');
  assert.equal(parsedKanban.columns[0]?.title, 'To do');

  const enBoard = buildNewArtifact('board', [], 'en');
  assert.equal(enBoard.path, 'boards/new-board.board.json');
  const parsedBoard = parseBoardFile(JSON.parse(enBoard.content));
  assert.ok(parsedBoard);
  assert.equal(parsedBoard.title, 'New Board');

  const ptKanban = createEmptyKanban();
  assert.equal(ptKanban.title, 'Novo Kanban');
  assert.equal(ptKanban.columns[0]?.title, 'A fazer');
  assert.equal(createEmptyBoard('en').title, 'New Board');
});

test('colisão de nomes padrão usa o idioma selecionado e adiciona sufixo', () => {
  const enNote = buildNewArtifact('note', ['notas/new-note.md'], 'en');
  assert.equal(enNote.path, 'notas/new-note-2.md');

  const ptNote = buildNewArtifact('note', ['notas/new-note.md'], 'pt-BR');
  assert.equal(ptNote.path, 'notas/nova-nota.md');
});
