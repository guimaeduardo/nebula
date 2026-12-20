import assert from 'node:assert/strict';
import test from 'node:test';
import type { BoardFile } from '../src/artifacts';
import {
  BOARD_BLOCK_DEFAULTS,
  BOARD_BLOCK_MIN_HEIGHT,
  BOARD_BLOCK_MIN_WIDTH,
  addEdge,
  addImageBlock,
  addNoteRefBlock,
  addTextBlock,
  applyBoardMutation,
  removeBlock,
  removeEdge,
  updateBlock,
  updateEdge
} from '../src/board';

function baseBoard(): BoardFile {
  return {
    id: 'board-1',
    title: 'Mapa',
    width: 400,
    height: 300,
    blocks: [
      { id: 'b1', type: 'text', x: 20, y: 20, w: 260, h: 140, content: 'Olá', tags: ['mvp'] },
      {
        id: 'b2',
        type: 'note-ref',
        x: 100,
        y: 100,
        w: 240,
        h: 100,
        ref: 'notas/ideia.md',
        tags: []
      }
    ],
    edges: [{ id: 'e1', from: 'b1', to: 'b2', label: 'detalha' }]
  };
}

test('board: adiciona texto, nota e imagem dentro dos limites fixos', () => {
  const board = { ...baseBoard(), blocks: [] };
  const text = addTextBlock(board, { x: 380, y: 280 });
  assert.equal(text.board.blocks.length, 1);
  const textBlock = text.board.blocks[0];
  assert.ok(textBlock);
  assert.equal(textBlock.type, 'text');
  assert.equal(textBlock.w, BOARD_BLOCK_DEFAULTS.text.w);
  assert.equal(textBlock.h, BOARD_BLOCK_DEFAULTS.text.h);
  assert.equal(textBlock.x, 400 - BOARD_BLOCK_DEFAULTS.text.w);
  assert.equal(textBlock.y, 300 - BOARD_BLOCK_DEFAULTS.text.h);

  const note = addNoteRefBlock(text.board, ' notas/outra.md ', { x: -30, y: 10 });
  const noteBlock = note.board.blocks[1];
  assert.equal(noteBlock?.type, 'note-ref');
  assert.equal(noteBlock?.ref, 'notas/outra.md');
  assert.equal(noteBlock?.x, 0);
  assert.throws(() => addNoteRefBlock(board, '   ', { x: 0, y: 0 }));

  const image = addImageBlock(note.board, 'anexos/foto.png', {
    x: 50,
    y: 50,
    w: 10,
    h: 1000
  });
  const imageBlock = image.board.blocks[2];
  assert.equal(imageBlock?.type, 'image');
  assert.equal(imageBlock?.ref, 'anexos/foto.png');
  assert.equal(imageBlock?.w, BOARD_BLOCK_MIN_WIDTH);
  assert.equal(imageBlock?.h, 300);
  assert.equal(imageBlock?.y, 0);
  assert.throws(() => addImageBlock(board, '', { x: 0, y: 0 }));
});

test('board: atualiza propriedades e limita geometria sem alterar id/tipo', () => {
  const updated = updateBlock(baseBoard(), 'b1', {
    x: 999,
    y: -40,
    content: 'Novo [[link]] #tag',
    tags: ['#MVP', 'mvp', 'inválida com espaço', 'novo']
  });
  const block = updated.blocks.find((entry) => entry.id === 'b1');
  assert.equal(block?.type, 'text');
  assert.equal(block?.x, 400 - block!.w);
  assert.equal(block?.y, 0);
  assert.equal(block?.content, 'Novo [[link]] #tag');
  assert.deepEqual(block?.tags, ['mvp', 'novo']);

  const resized = updateBlock(updated, 'b1', { w: 10, h: 10 });
  const resizedBlock = resized.blocks.find((entry) => entry.id === 'b1');
  assert.equal(resizedBlock?.w, BOARD_BLOCK_MIN_WIDTH);
  assert.equal(resizedBlock?.h, BOARD_BLOCK_MIN_HEIGHT);

  const withRef = addImageBlock(baseBoard(), 'anexos/a.png', { x: 0, y: 0 });
  const cleared = updateBlock(withRef.board, withRef.blockId, { ref: '   ' });
  assert.equal(cleared.blocks.find((entry) => entry.id === withRef.blockId)?.ref, undefined);
  assert.equal(updateBlock(baseBoard(), 'inexistente', { content: 'x' }).blocks.length, 2);
});

test('board: remove bloco em cascata e gerencia arestas sem duplicar', () => {
  const withBlock = addTextBlock(baseBoard(), { x: 0, y: 0 });
  assert.ok(withBlock.board.blocks.some((block) => block.id === withBlock.blockId));

  const edge = addEdge(withBlock.board, 'b1', withBlock.blockId, '  liga  ');
  assert.ok(edge);
  assert.equal(edge.board.edges.length, 2);
  assert.equal(edge.board.edges[1]?.label, 'liga');
  assert.equal(addEdge(edge.board, 'b1', withBlock.blockId), null);
  assert.equal(addEdge(edge.board, 'b1', 'b1'), null);
  assert.equal(addEdge(edge.board, 'b1', 'inexistente'), null);
  assert.equal(addEdge(edge.board, 'b2', 'b1', 'inversa')?.board.edges.length, 3);

  const relabeled = updateEdge(edge.board, 'e1', { label: '  explica  ' });
  assert.equal(relabeled.edges[0]?.label, 'explica');
  assert.equal(updateEdge(relabeled, 'e1', { label: 'explica' }), relabeled);

  const withoutEdge = removeEdge(relabeled, 'e1');
  assert.equal(withoutEdge.edges.length, 1);
  assert.equal(removeEdge(withoutEdge, 'e1'), withoutEdge);

  const removed = removeBlock(withoutEdge, 'b1');
  assert.deepEqual(removed.blocks.map((block) => block.id), ['b2', withBlock.blockId]);
  assert.equal(
    removed.edges.some((entry) => entry.from === 'b1' || entry.to === 'b1'),
    false
  );
  assert.equal(removeBlock(removed, 'inexistente'), removed);
});

test('applyBoardMutation preserva campos desconhecidos e rejeita JSON inválido', () => {
  const raw = JSON.stringify({
    id: 'board-1',
    title: 'Mapa',
    width: 400,
    height: 300,
    palette: 'quente',
    blocks: [
      {
        id: 'b1',
        type: 'text',
        x: 20,
        y: 20,
        w: 200,
        h: 100,
        content: 'Olá',
        tags: [],
        cor: 'azul'
      }
    ],
    edges: []
  });

  const next = applyBoardMutation(raw, (board) =>
    updateBlock(board, 'b1', { content: 'Atualizado' })
  );
  assert.ok(next);
  const parsed = JSON.parse(next) as Record<string, unknown>;
  assert.equal(parsed.palette, 'quente');
  assert.equal(parsed.width, 400);
  assert.equal((parsed.blocks as Array<Record<string, unknown>>)[0]?.cor, 'azul');
  assert.equal((parsed.blocks as Array<Record<string, unknown>>)[0]?.content, 'Atualizado');
  assert.ok(next.endsWith('\n'));

  assert.equal(applyBoardMutation('{ inválido', (board) => board), null);
  assert.equal(
    applyBoardMutation('{"id":"x"}', (board) => board),
    null
  );
  assert.equal(
    applyBoardMutation(raw, (board) => ({ ...board, width: -1 })),
    null
  );
});
