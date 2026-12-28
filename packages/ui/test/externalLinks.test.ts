import assert from 'node:assert/strict';
import test from 'node:test';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorSelection, EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { normalizeExternalHttpUrl } from '../src/lib/desktop/externalLinks.ts';
import { formatExternalLink } from '../src/modules/notes/editor/externalLinkEditing.ts';
import { findExternalLinks } from '../src/modules/notes/editor/externalLinks.ts';

function stateWith(doc: string): EditorState {
  return EditorState.create({
    doc,
    extensions: [markdown({ base: markdownLanguage })]
  });
}

test('aceita apenas URLs HTTP(S) absolutas e seguras', () => {
  assert.equal(normalizeExternalHttpUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(normalizeExternalHttpUrl(' http://example.com '), 'http://example.com/');
  for (const invalid of [
    'javascript:alert(1)',
    'data:text/html,<h1>x</h1>',
    'file:///etc/passwd',
    '/relativo',
    'https://exa mple.com',
    'https://'
  ]) {
    assert.equal(normalizeExternalHttpUrl(invalid), null, invalid);
  }
});

test('encontra links Markdown inline e ignora wikilinks, código e referências', () => {
  const doc = [
    'Veja [Site](https://example.com/a) e [outro](http://x.y).',
    'Também [[Nota]] e `[codigo](https://code.example)` e [inseguro](javascript:alert(1)).',
    '',
    '[ref]: https://ref.example'
  ].join('\n');
  const links = findExternalLinks(stateWith(doc));

  assert.deepEqual(
    links.map((link) => ({
      label: link.label,
      url: link.url,
      raw: doc.slice(link.from, link.to)
    })),
    [
      { label: 'Site', url: 'https://example.com/a', raw: '[Site](https://example.com/a)' },
      { label: 'outro', url: 'http://x.y/', raw: '[outro](http://x.y)' }
    ]
  );
});

test('formatExternalLink envolve a seleção com placeholder e seleciona a URL', () => {
  let state = stateWith('Visitar documentação').update({
    selection: EditorSelection.single(8, 20)
  }).state;
  const view = {
    get state() {
      return state;
    },
    dispatch(transaction: Parameters<EditorState['update']>[0]) {
      state = state.update(transaction).state;
    }
  } as unknown as EditorView;

  assert.equal(formatExternalLink(view), true);
  assert.equal(state.doc.toString(), 'Visitar [documentação](https://)');
  const selection = state.selection.main;
  assert.equal(state.sliceDoc(selection.from, selection.to), 'https://');
  assert.equal(selection.from, 'Visitar [documentação]('.length);
});
