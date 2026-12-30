import assert from 'node:assert/strict';
import test from 'node:test';
import { THEME_IDS } from '@nebula/shared';
import { catalogs, getCatalog, resolveLocale, type Catalog } from '../src/lib/i18n/catalog.ts';
import { formatDate, formatNumber, formatTime } from '../src/lib/i18n/formatters.ts';
import { copy } from '../src/lib/copy.ts';
import {
  formatLongDate,
  formatMonthYear,
  formatWeekRange,
  getWeekdayLabels,
  itemKindLabel
} from '../src/modules/calendar/calendarItems.ts';

function catalogShape(value: unknown, prefix = ''): string[] {
  if (typeof value === 'function') {
    return [`${prefix}:function`];
  }
  if (typeof value === 'string') {
    return [`${prefix}:string`];
  }
  if (value !== null && typeof value === 'object') {
    return Object.entries(value)
      .flatMap(([key, entry]) => catalogShape(entry, prefix.length === 0 ? key : `${prefix}.${key}`))
      .sort();
  }
  return [`${prefix}:${typeof value}`];
}

test('pt-BR e en mantêm a mesma estrutura de chaves e funções', () => {
  const base = catalogs['pt-BR'];
  const english = catalogs.en;

  assert.deepEqual(catalogShape(english), catalogShape(base));
  for (const value of [base, english] as Catalog[]) {
    assert.ok(value.sector.pickerTitle.length > 0);
    assert.ok(value.fileTree.deleteMessage('nota.md').includes('nota.md'));
  }
});

test('resolveLocale e getCatalog fazem fallback seguro para en', () => {
  assert.equal(resolveLocale('pt-BR'), 'pt-BR');
  assert.equal(resolveLocale('fr'), 'en');
  assert.equal(resolveLocale(undefined), 'en');
  assert.equal(getCatalog('fr').sector.pickerTitle, 'Select a sector');
  assert.equal(getCatalog('pt-BR').sector.pickerTitle, 'Selecione um setor');
  assert.deepEqual(copy.starMap, catalogs['pt-BR'].starMap);
  assert.deepEqual(copy.probe, catalogs['pt-BR'].probe);
  assert.deepEqual(copy.sector, catalogs['pt-BR'].sector);
});

test('formatadores Intl respeitam o locale informado', () => {
  const date = new Date(Date.UTC(2026, 11, 20, 15, 30));
  const dateOptions = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'UTC'
  } satisfies Intl.DateTimeFormatOptions;

  assert.equal(formatDate(date, 'pt-BR', dateOptions), '20/12/2026');
  assert.equal(formatDate(date, 'en', dateOptions), '12/20/2026');
  assert.equal(
    formatTime(date, 'pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }),
    '15:30'
  );
  assert.equal(
    formatTime(date, 'en', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' }),
    '15:30'
  );
  assert.equal(formatNumber(1234.5, 'pt-BR', { minimumFractionDigits: 1 }), '1.234,5');
  assert.equal(formatNumber(1234.5, 'en', { minimumFractionDigits: 1 }), '1,234.5');
});


test('calendário formata datas, dias da semana e labels pelo locale', () => {
  assert.equal(formatLongDate('2026-12-20', 'pt-BR'), 'Domingo, 20 de dezembro de 2026');
  assert.equal(formatLongDate('2026-12-20', 'en'), 'Sunday, December 20, 2026');
  assert.equal(formatMonthYear('2026-12-20', 'pt-BR'), 'Dezembro de 2026');
  assert.equal(formatMonthYear('2026-12-20', 'en'), 'December 2026');
  assert.match(formatWeekRange('2026-12-14', '2026-12-20', 'pt-BR'), /2026$/);
  assert.match(formatWeekRange('2026-12-14', '2026-12-20', 'en'), /2026$/);
  assert.equal(getWeekdayLabels('pt-BR').length, 7);
  assert.equal(getWeekdayLabels('en').length, 7);
  assert.notDeepEqual(getWeekdayLabels('pt-BR'), getWeekdayLabels('en'));
  assert.equal(itemKindLabel('note', 'pt-BR'), 'Nota diária');
  assert.equal(itemKindLabel('note', 'en'), 'Daily note');
});


test('catálogo cobre notas, Kanban, Canvas e Grafo com interpolações', () => {
  for (const locale of ['pt-BR', 'en'] as const) {
    const catalog = getCatalog(locale);
    assert.ok(catalog.notes.menuAria.length > 0);
    assert.ok(catalog.notes.contentAria('Nota A').includes('Nota A'));
    assert.ok(catalog.notes.kanbanTarget('Kanban A', 'Coluna B').includes('Kanban A'));
    assert.ok(catalog.kanban.deleteColumnMessage('Coluna', 2, '2').includes('Coluna'));
    assert.ok(catalog.kanban.column.delete(1, '1').includes('1'));
    assert.ok(catalog.kanban.editor.invalidTag.length > 0);
    assert.ok(catalog.kanban.editor.colorLabel.length > 0);
    assert.ok(catalog.kanban.editor.colorNone.length > 0);
    for (const label of Object.values(catalog.kanban.editor.colorNames)) {
      assert.ok(label.length > 0);
    }
    assert.ok(catalog.canvas.properties.missingRef('notas/a.md').includes('notas/a.md'));
    assert.ok(catalog.canvas.edgeAria('a', 'b').includes('a'));
    assert.ok(catalog.starMap.countVisible('1', '2').length > 0);
    assert.ok(catalog.starMap.focusHint('Nó').includes('Nó'));
    assert.ok(catalog.starMap.neighbors(1, '1').length > 0);
    assert.ok(catalog.starMap.describeCounts('1', '2').length > 0);
    assert.ok(catalog.tagList.filterTitle('ideia').includes('#ideia'));
    assert.ok(catalog.inspector.openTitle('notas/a.md').includes('notas/a.md'));
    assert.ok(catalog.pomodoro.modeButtonAria('Foco').length > 0);
    assert.ok(catalog.pomodoro.pillOpenAria('Foco', '25:00', 'Sem tarefa').includes('25:00'));
    assert.ok(catalog.language.label.length > 0);
    assert.ok(catalog.language.saveError.length > 0);
    assert.ok(catalog.sector.deleteConfirmMessage('Estudos').includes('Estudos'));
    assert.ok(catalog.sector.deleteConfirmNext('Trabalho').includes('Trabalho'));
    assert.ok(catalog.sector.deleteLastHint.length > 0);
    assert.ok(catalog.sector.deleteErrors.last.length > 0);
    assert.ok(catalog.sector.deleteErrors.save.length > 0);
  }

  assert.equal(
    catalogs['pt-BR'].kanban.deleteColumnMessage('X', 1, '1'),
    'Excluir a coluna “X” e 1 Card nela? Esta ação não pode ser desfeita.'
  );
  assert.equal(formatNumber(0.5, 'pt-BR', { style: 'percent' }), '50%');
});


test('seletor de idioma expõe as opções conforme o locale ativo', () => {
  assert.equal(catalogs['pt-BR'].language.options.ptBR, 'Português (Brasil)');
  assert.equal(catalogs['pt-BR'].language.options.en, 'Inglês');
  assert.equal(catalogs.en.language.options.ptBR, 'Português (Brasil)');
  assert.equal(catalogs.en.language.options.en, 'English');
});


test('rótulos do seletor de temas acompanham o locale ativo', () => {
  const expectedPt = {
    dark: 'Vácuo',
    light: 'Zenite',
    blue: 'Abismo',
    green: 'Esmeralda',
    red: 'Marte',
    yellow: 'Supernova'
  } as const;
  const expectedEn = {
    dark: 'Void',
    light: 'Zenith',
    blue: 'Abyss',
    green: 'Emerald',
    red: 'Mars',
    yellow: 'Supernova'
  } as const;

  for (const id of THEME_IDS) {
    assert.equal(getCatalog('pt-BR').themes[id], expectedPt[id]);
    assert.equal(getCatalog('en').themes[id], expectedEn[id]);
  }
});

test('rótulos de cor dos Cards do Kanban acompanham o locale ativo', () => {
  assert.equal(catalogs['pt-BR'].kanban.editor.colorLabel, 'Cor do Card');
  assert.equal(catalogs['pt-BR'].kanban.editor.colorNone, 'Sem cor');
  assert.deepEqual(catalogs['pt-BR'].kanban.editor.colorNames, {
    red: 'Vermelho',
    orange: 'Laranja',
    yellow: 'Amarelo',
    green: 'Verde',
    teal: 'Verde-água',
    blue: 'Azul',
    purple: 'Roxo',
    pink: 'Rosa',
    slate: 'Ardósia',
    cyan: 'Ciano',
    mint: 'Menta',
    amber: 'Âmbar',
    lavender: 'Lavanda'
  });
  assert.equal(catalogs.en.kanban.editor.colorLabel, 'Card color');
  assert.equal(catalogs.en.kanban.editor.colorNone, 'No color');
  assert.deepEqual(catalogs.en.kanban.editor.colorNames, {
    red: 'Red',
    orange: 'Orange',
    yellow: 'Yellow',
    green: 'Green',
    teal: 'Teal',
    blue: 'Blue',
    purple: 'Purple',
    pink: 'Pink',
    slate: 'Slate',
    cyan: 'Cyan',
    mint: 'Mint',
    amber: 'Amber',
    lavender: 'Lavender'
  });
});
