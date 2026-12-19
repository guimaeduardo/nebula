import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractFirstHeading,
  extractTags,
  extractWikilinks,
  normalizeTag,
  parseContent
} from '../src/content';

test('extrai wikilinks simples, com âncora, rótulo e ambos', () => {
  const links = extractWikilinks(
    'Veja [[Bem-vindo]], [[Guia#Instalação]], [[Mapa|Rótulo]] e [[Nota#Secção|Outro]].'
  );

  assert.deepEqual(
    links.map(({ target, heading, alias }) => ({ target, heading, alias })),
    [
      { target: 'Bem-vindo', heading: null, alias: null },
      { target: 'Guia', heading: 'Instalação', alias: null },
      { target: 'Mapa', heading: null, alias: 'Rótulo' },
      { target: 'Nota', heading: 'Secção', alias: 'Outro' }
    ]
  );
  assert.equal(links[0]?.raw, '[[Bem-vindo]]');
  assert.equal(links[0]?.end, links[0]!.start + links[0]!.raw.length);
});

test('ignora wikilinks vazios, escapados e dentro de código', () => {
  const links = extractWikilinks(
    '[[]] \\[[Escapado]] `[[Inline]]`\n```\n[[Bloco]]\n```\n[[Válido]]'
  );
  assert.deepEqual(
    links.map((link) => link.target),
    ['Válido']
  );
});

test('extrai tags com acentos, números, hífen e barra e normaliza', () => {
  const tags = extractTags('#Infra #revisão #2026 #projeto/nebulosa (ok#tag) #a-b-');
  assert.deepEqual(
    tags.map((tag) => tag.tag),
    ['infra', 'revisão', '2026', 'projeto/nebulosa', 'a-b']
  );
  assert.equal(tags[1]?.raw, '#revisão');
});

test('não confunde títulos, URLs, código ou tags escapadas com tags', () => {
  const tags = extractTags(
    '# Título\nhttps://exemplo.test/#âncora\n`#inline`\n```\n#bloco\n```\n\\#escapada\n##também-não'
  );
  assert.deepEqual(tags, []);
});

test('normaliza tags de arrays e rejeita formas inválidas', () => {
  assert.equal(normalizeTag(' #Projeto/NeBuLoSa '), 'projeto/nebulosa');
  assert.equal(normalizeTag('sem-tag-'), null);
  assert.equal(normalizeTag('com espaço'), null);
  assert.equal(normalizeTag('##'), null);
});

test('extrai o primeiro H1 fora de blocos de código', () => {
  const markdown = '```md\n# Falso\n```\n\n# Título real #\n\n# Outro';
  assert.equal(extractFirstHeading(markdown), 'Título real');
  assert.equal(extractFirstHeading('Sem título'), null);
  assert.equal(extractFirstHeading('## Apenas H2'), null);
});

test('parseContent devolve links e tags da mesma fonte', () => {
  const parsed = parseContent('Ligue [[Alvo]] e marque #ideia.');
  assert.equal(parsed.wikilinks.length, 1);
  assert.deepEqual(
    parsed.tags.map((tag) => tag.tag),
    ['ideia']
  );
});
