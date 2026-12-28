import assert from 'node:assert/strict';
import test from 'node:test';
import type { IndexSourceFile } from '@nebula/core-indexer';
import {
  WorkspaceSearchIndex,
  createSearchDocuments,
  normalizeSearchText
} from '../src/lib/search/workspaceSearch.ts';

const project = { slug: 'estudos', name: 'Estudos' };

const sources: IndexSourceFile[] = [
  {
    path: 'notas/ideia-backup.md',
    kind: 'note',
    content: '# Ideia de backup\n\nGuardar os arquivos em ZIP com #Infra e #Planejamento.'
  },
  {
    path: 'notas/reuniao.md',
    kind: 'note',
    content: '# Reunião semanal\n\nRevisar o contrato e documentar os próximos passos.'
  },
  {
    path: 'boards/tarefas.kanban.json',
    kind: 'kanban',
    content: JSON.stringify({
      id: 'kanban-1',
      title: 'Tarefas do setor',
      columns: [
        { id: 'col-1', title: 'A fazer', cardIds: ['card-1', 'card-2'] },
        { id: 'col-2', title: 'Feito', cardIds: [] }
      ],
      cards: {
        'card-1': {
          id: 'card-1',
          title: 'Revisão do contrato',
          description: 'Conferir cláusulas #juridico',
          tags: ['infra'],
          checklist: []
        },
        'card-2': {
          id: 'card-2',
          title: 'Publicar relatório',
          description: 'Enviar para a equipa',
          tags: [],
          checklist: []
        }
      }
    })
  }
];

function createIndex(overrides?: (slug: string, path: string) => string | null) {
  return new WorkspaceSearchIndex(createSearchDocuments(project, sources, overrides));
}

test('normaliza maiúsculas e diacríticos para busca', () => {
  assert.equal(normalizeSearchText('Reunião Ágil'), 'reuniao agil');
});

test('busca por título, caminho, conteúdo, tags e cards do Kanban', () => {
  const index = createIndex();

  const byTitle = index.search('ideia backup');
  assert.equal(byTitle[0]?.kind, 'note');
  assert.equal(byTitle[0]?.path, 'notas/ideia-backup.md');
  assert.match(byTitle[0]?.snippet ?? '', /ZIP/);

  const byPath = index.search('reuniao');
  assert.deepEqual(
    byPath.map((result) => result.path),
    ['notas/reuniao.md']
  );

  const byTag = index.search('#planejamento');
  assert.equal(byTag[0]?.path, 'notas/ideia-backup.md');
  assert.deepEqual(byTag[0]?.tags, ['infra', 'planejamento']);

  const byContent = index.search('clausulas');
  assert.equal(byContent[0]?.kind, 'card');
  assert.equal(byContent[0]?.cardId, 'card-1');
  assert.equal(byContent[0]?.path, 'boards/tarefas.kanban.json');
  assert.match(byContent[0]?.context ?? '', /A fazer/);

  const byCardTag = index.search('infra');
  assert.ok(byCardTag.some((result) => result.cardId === 'card-1'));
  assert.ok(byCardTag.some((result) => result.kind === 'note'));

  assert.deepEqual(index.search('   '), []);
  assert.deepEqual(index.search('inexistente-xyz'), []);
});

test('rascunho ativo substitui o conteúdo em disco sem alterar a fonte', () => {
  const index = createIndex((_slug, path) =>
    path === 'notas/reuniao.md'
      ? '# Reunião semanal\n\nTexto ainda não persistido com palavras novas.'
      : null
  );

  assert.equal(index.search('palavras novas')[0]?.path, 'notas/reuniao.md');
  assert.deepEqual(index.search('contrato documentar'), []);
});
