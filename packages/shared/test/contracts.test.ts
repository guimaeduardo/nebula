import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyProjectFilePath, parseBoardFile, parseKanbanFile } from '../src/artifacts';
import { createArtifactId, isValidSlug, slugify } from '../src/naming';
import {
  cleanProjectName,
  normalizeProjectColor,
  parseProjectManifest,
  projectFilePath,
  projectRootPath
} from '../src/project';
import { createWorkspaceSettings, parseWorkspaceSettings } from '../src/settings';

test('slugify remove acentos, normaliza separadores e aplica fallback', () => {
  assert.equal(slugify('  Meu Projeto Incrível!!  '), 'meu-projeto-incrivel');
  assert.equal(slugify('---'), 'projeto');
  assert.equal(slugify('Ação / 2026'), 'acao-2026');
  assert.equal(isValidSlug(slugify('Universo')), true);
  assert.equal(isValidSlug('Com Espaço'), false);
  assert.equal(isValidSlug('../fora'), false);
});

test('createArtifactId devolve prefixo limpo e identificador único', () => {
  const first = createArtifactId('Kanban!');
  const second = createArtifactId('kanban');
  assert.match(first, /^kanban-[a-z0-9]+-[a-z0-9]+$/);
  assert.notEqual(first, second);
});

test('parseWorkspaceSettings usa fallback de tema e ignora projeto inválido', () => {
  const parsed = parseWorkspaceSettings(
    { version: 99, theme: 'roxo', activeProject: '../fora' },
    { fallbackTheme: 'light' }
  );
  assert.equal(parsed.settings.version, 1);
  assert.equal(parsed.settings.theme, 'light');
  assert.equal(parsed.settings.activeProject, null);
  assert.equal(parsed.settings.locale, 'pt-BR');
  assert.equal(parsed.issues.length, 3);

  const valid = parseWorkspaceSettings(
    { version: 1, theme: 'blue', activeProject: 'meu-projeto' },
    { fallbackTheme: 'light' }
  );
  assert.deepEqual(valid.settings, createWorkspaceSettings('blue', 'meu-projeto'));
  assert.deepEqual(valid.issues, []);
});

test('parseWorkspaceSettings persiste pomodoroCollapsed com fallback tolerante', () => {
  const legacy = parseWorkspaceSettings({ version: 1, theme: 'dark', activeProject: null });
  assert.equal(legacy.settings.pomodoroCollapsed, false);
  assert.deepEqual(legacy.issues, []);

  const collapsed = parseWorkspaceSettings({
    version: 1,
    theme: 'dark',
    activeProject: null,
    pomodoroCollapsed: true
  });
  assert.equal(collapsed.settings.pomodoroCollapsed, true);
  assert.deepEqual(collapsed.issues, []);

  const invalid = parseWorkspaceSettings({
    version: 1,
    theme: 'dark',
    activeProject: null,
    pomodoroCollapsed: 'sim'
  });
  assert.equal(invalid.settings.pomodoroCollapsed, false);
  assert.equal(invalid.issues.length, 1);
});

test('parseWorkspaceSettings valida locale e usa pt-BR como fallback seguro', () => {
  const localized = parseWorkspaceSettings({
    version: 1,
    theme: 'blue',
    activeProject: 'meu-projeto',
    locale: 'en'
  });
  assert.equal(localized.settings.locale, 'en');
  assert.deepEqual(localized.issues, []);

  const invalidLocale = parseWorkspaceSettings({
    version: 1,
    theme: 'dark',
    activeProject: null,
    locale: 'fr'
  });
  assert.equal(invalidLocale.settings.locale, 'pt-BR');
  assert.equal(invalidLocale.issues.length, 1);
  assert.match(invalidLocale.issues[0] ?? '', /pt-BR/);
});

test('parseProjectManifest valida versão, nome e campos opcionais', () => {
  const manifest = parseProjectManifest({
    version: 1,
    name: '  Estudos   de IA ',
    icon: '🚀',
    color: '#AABBCC',
    theme: 'green',
    createdAt: '2026-12-19T12:00:00.000Z'
  });
  assert.deepEqual(manifest, {
    version: 1,
    name: 'Estudos de IA',
    icon: '🚀',
    color: '#aabbcc',
    theme: 'green',
    createdAt: '2026-12-19T12:00:00.000Z'
  });

  assert.equal(parseProjectManifest({ version: 2, name: 'X', createdAt: 'agora' }), null);
  assert.equal(parseProjectManifest({ version: 1, name: '  ', createdAt: 'agora' }), null);
  assert.equal(parseProjectManifest({ version: 1, name: 'X' }), null);
});

test('helpers de projeto rejeitam slugs inválidos', () => {
  assert.equal(projectRootPath('meu-projeto'), 'projetos/meu-projeto');
  assert.equal(
    projectFilePath('meu-projeto', 'notas/ideia.md'),
    'projetos/meu-projeto/notas/ideia.md'
  );
  assert.throws(() => projectRootPath('../fora'));
  assert.equal(cleanProjectName('Nome válido'), 'Nome válido');
  assert.equal(normalizeProjectColor('#123'), null);
});

test('classifica apenas notas, kanbans e boards do projeto', () => {
  assert.equal(classifyProjectFilePath('notas/ideia.md'), 'note');
  assert.equal(classifyProjectFilePath('notas/sub/ideia.MD'), 'note');
  assert.equal(classifyProjectFilePath('boards/tarefas.kanban.json'), 'kanban');
  assert.equal(classifyProjectFilePath('boards/sub/mapa.board.json'), 'board');
  assert.equal(classifyProjectFilePath('boards/outro.json'), null);
  assert.equal(classifyProjectFilePath('grafos/visao.graph.json'), null);
  assert.equal(classifyProjectFilePath('notas/boards.json'), null);
});

test('parseKanbanFile valida a raiz e normaliza cards e tags', () => {
  const parsed = parseKanbanFile({
    id: 'kanban-1',
    title: 'Tarefas',
    columns: [{ id: 'col-1', title: 'A fazer', cardIds: ['card-1'] }],
    cards: {
      'card-1': {
        id: 'card-1',
        title: 'Configurar backup',
        description: 'Ver [[Estratégia de backup]]',
        tags: ['#Infra', 'inválida com espaço'],
        checklist: [{ id: 'c1', text: 'Definir pasta', done: true }]
      }
    }
  });

  assert.equal(parsed?.columns.length, 1);
  assert.deepEqual(parsed?.cards['card-1']?.tags, ['infra']);
  assert.equal(parsed?.cards['card-1']?.description, 'Ver [[Estratégia de backup]]');
  assert.equal(parseKanbanFile({ id: 'x' }), null);
});

test('parseBoardFile valida a raiz e normaliza blocos e setas', () => {
  const parsed = parseBoardFile({
    id: 'board-1',
    title: 'Mapa',
    width: 1920,
    height: 1080,
    blocks: [
      { id: 'b1', type: 'text', x: 10, y: 20, w: 200, h: 100, content: 'Ideia', tags: ['#MVP'] },
      { id: 'inválido', type: 'text' }
    ],
    edges: [{ id: 'e1', from: 'b1', to: 'b2' }]
  });

  assert.equal(parsed?.blocks.length, 1);
  assert.deepEqual(parsed?.blocks[0]?.tags, ['mvp']);
  assert.deepEqual(parsed?.edges, [{ id: 'e1', from: 'b1', to: 'b2', label: '' }]);
  assert.equal(parseBoardFile({ id: 'board-1', title: 'Mapa', width: 0, height: 1080, blocks: [], edges: [] }), null);
});
