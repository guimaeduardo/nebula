import assert from 'node:assert/strict';
import test from 'node:test';
import { parseBlockMarkdown, parseInlineMarkdown } from '../src/markdown';

test('inline markdown: texto, negrito, itálico, código, wikilinks e tags', () => {
  const tokens = parseInlineMarkdown(
    'Olá **forte** e *leve* com `código` [[Nota|apelido]] #tag'
  );
  assert.deepEqual(tokens, [
    { type: 'text', text: 'Olá ' },
    { type: 'strong', text: 'forte' },
    { type: 'text', text: ' e ' },
    { type: 'em', text: 'leve' },
    { type: 'text', text: ' com ' },
    { type: 'code', text: 'código' },
    { type: 'text', text: ' ' },
    { type: 'wikilink', raw: '[[Nota|apelido]]', target: 'Nota', label: 'apelido' },
    { type: 'text', text: ' ' },
    { type: 'tag', raw: '#tag', tag: 'tag' }
  ]);
});

test('inline markdown: usa heading do wikilink sem alias como rótulo', () => {
  assert.deepEqual(parseInlineMarkdown('[[Nota#Secção]]'), [
    {
      type: 'wikilink',
      raw: '[[Nota#Secção]]',
      target: 'Nota',
      label: 'Nota#Secção'
    }
  ]);
});

test('inline markdown: código inline não interpreta tags nem wikilinks', () => {
  const tokens = parseInlineMarkdown('`#tag [[Nota]] **x**`');
  assert.deepEqual(tokens, [{ type: 'code', text: '#tag [[Nota]] **x**' }]);
  assert.deepEqual(parseInlineMarkdown(''), []);
});

test('block markdown: parágrafos, títulos até nível 3 e listas', () => {
  const blocks = parseBlockMarkdown(
    '# Título\r\n\r\nParágrafo **forte**\nsegunda linha\n\n## Secção\n### Sub\n- item *um*\n* item [[Nota]]\n#### Quatro'
  );

  assert.deepEqual(
    blocks.map((block) => block.type),
    ['heading', 'paragraph', 'heading', 'heading', 'list', 'list', 'heading']
  );
  assert.equal(blocks[0]?.type === 'heading' ? blocks[0].level : null, 1);
  assert.deepEqual(blocks[1], {
    type: 'paragraph',
    tokens: [
      { type: 'text', text: 'Parágrafo ' },
      { type: 'strong', text: 'forte' },
      { type: 'text', text: '\nsegunda linha' }
    ]
  });
  assert.equal(blocks[2]?.type === 'heading' ? blocks[2].level : null, 2);
  assert.equal(blocks[3]?.type === 'heading' ? blocks[3].level : null, 3);
  assert.deepEqual(blocks[4], {
    type: 'list',
    marker: '•',
    tokens: [
      { type: 'text', text: 'item ' },
      { type: 'em', text: 'um' }
    ]
  });
  assert.equal(blocks[5]?.type === 'list' ? blocks[5].marker : null, '•');
  assert.equal(blocks[6]?.type === 'heading' ? blocks[6].level : null, 3);
});

test('block markdown: texto vazio ou só espaços não produz blocos', () => {
  assert.deepEqual(parseBlockMarkdown(''), []);
  assert.deepEqual(parseBlockMarkdown('  \n\t\n'), []);
});
