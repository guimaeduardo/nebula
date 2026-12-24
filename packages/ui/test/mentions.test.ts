import assert from 'node:assert/strict';
import test from 'node:test';
import type { IndexedFile, IndexedFileKind } from '@nebula/core-indexer';
import {
  applyMentionCompletion,
  buildMentionCandidates,
  clampMenuPosition,
  detectMention,
  mentionInsertion,
  moveMentionSelection
} from '../src/lib/editor/autocomplete/mentions.ts';

function file(path: string, title: string, kind: IndexedFileKind): IndexedFile {
  return {
    path,
    title,
    kind,
    tags: [],
    outgoing: [],
    backlinks: [],
    issue: null
  };
}

const files = [
  file('notas/reuniao.md', 'Reunião semanal', 'note'),
  file('notas/ideia.md', 'Ideia', 'note'),
  file('boards/mapa.board.json', 'Mapa', 'board'),
  file('boards/tarefas.kanban.json', 'Tarefas', 'kanban')
];

test('detecta wikilinks e tags ativos antes do cursor', () => {
  assert.deepEqual(detectMention('Texto [[reun', 12), {
    kind: 'wikilink',
    from: 8,
    to: 12,
    query: 'reun'
  });
  assert.deepEqual(detectMention('Texto #casa', 11), {
    kind: 'tag',
    from: 6,
    to: 11,
    query: 'casa'
  });
  assert.equal(detectMention('[[link]] depois', 14), null);
  assert.equal(detectMention('texto #tag ', 11), null);
  assert.equal(detectMention('foo#tag', 7), null);
  assert.equal(detectMention('# Título', 8), null);
  assert.equal(detectMention('\\#escapado', 10), null);
});

test('sugere notas, Boards e tags sem diferenciar acentos ou maiúsculas', () => {
  const wikilink = detectMention('[[reun', 5);
  assert.ok(wikilink);
  const notes = buildMentionCandidates(wikilink, files, [], null);
  assert.equal(notes[0]?.label, 'Reunião semanal');
  assert.equal(notes[0]?.insertText, 'Reunião semanal');
  assert.equal(notes.some((entry) => entry.kind === 'kanban'), false);

  const tag = detectMention('#Org', 4);
  assert.ok(tag);
  const tags = buildMentionCandidates(tag, [], ['#Organizacao', 'organizacao', 'mvp'], null);
  assert.deepEqual(
    tags.map((entry) => entry.label),
    ['#Organizacao']
  );
});

test('conclui wikilinks sem duplicar um fechamento existente e reposiciona o cursor', () => {
  const text = 'Veja [[reun]] agora';
  const match = detectMention('Veja [[reun]] agora', 11);
  assert.ok(match);
  const candidate = buildMentionCandidates(match, files, [], null)[0];
  assert.ok(candidate);

  const insertion = mentionInsertion(text, match, candidate);
  assert.equal(insertion.insert, 'Reunião semanal');
  assert.equal(insertion.caret, insertion.from + candidate.insertText.length + 2);

  const result = applyMentionCompletion(text, match, candidate);
  assert.equal(result.text, 'Veja [[Reunião semanal]] agora');
  assert.equal(result.text.slice(0, result.caret), 'Veja [[Reunião semanal]]');
});

test('conclui wikilink aberto adicionando o fechamento e tags com o cursor no fim', () => {
  const openText = 'Veja [[reun';
  const openMatch = detectMention(openText, openText.length);
  assert.ok(openMatch);
  const openCandidate = buildMentionCandidates(openMatch, files, [], null)[0];
  assert.ok(openCandidate);
  const openResult = applyMentionCompletion(openText, openMatch, openCandidate);
  assert.equal(openResult.text, 'Veja [[Reunião semanal]]');
  assert.equal(openResult.caret, openResult.text.length);

  const tagText = 'Tema #org hoje';
  const tagMatch = detectMention('Tema #org', 9);
  assert.ok(tagMatch);
  const tagCandidate = buildMentionCandidates(tagMatch, [], ['organizacao'], null)[0];
  assert.ok(tagCandidate);
  const tagResult = applyMentionCompletion('Tema #org hoje', tagMatch, tagCandidate);
  assert.equal(tagResult.text, 'Tema #organizacao hoje');
  assert.equal(tagResult.caret, 'Tema #organizacao'.length);
});

test('navegação circular e posicionamento do menu respeitam os limites da viewport', () => {
  assert.equal(moveMentionSelection(0, 1, 3), 1);
  assert.equal(moveMentionSelection(2, 1, 3), 0);
  assert.equal(moveMentionSelection(0, -1, 3), 2);

  const below = clampMenuPosition(
    { left: 100, top: 100, bottom: 120, height: 20 },
    { width: 240, height: 160 },
    { width: 800, height: 600 }
  );
  assert.deepEqual(below, { left: 100, top: 124, placement: 'below' });

  const above = clampMenuPosition(
    { left: 760, top: 520, bottom: 540, height: 20 },
    { width: 240, height: 160 },
    { width: 800, height: 600 }
  );
  assert.deepEqual(above, { left: 552, top: 356, placement: 'above' });
});
