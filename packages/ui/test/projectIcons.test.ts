import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getProjectIconChoices,
  SPACE_PROJECT_ICONS
} from '../src/lib/components/projects/projectIcons.ts';

test('oferece o conjunto espacial com opção sem ícone', () => {
  const expected = ['', '🪐', '🌌', '🛸', '☄️', '🛰️', '🔭', '🌑', '✨', '🚀', '🌠'];
  const icons: readonly string[] = SPACE_PROJECT_ICONS;

  assert.deepEqual(icons, expected);
  assert.deepEqual(getProjectIconChoices(null), expected.map((value) => ({ value, isLegacy: false })));
  assert.ok(icons.every((icon) => icon.length <= 16));
});

test('mantém um ícone guardado fora do conjunto espacial como opção extra', () => {
  const choices = getProjectIconChoices('📚');

  assert.deepEqual(choices.at(-1), { value: '📚', isLegacy: true });
  assert.equal(choices.filter((choice) => choice.value === '📚').length, 1);
});

test('não duplica um ícone guardado que já pertence ao conjunto espacial', () => {
  const choices = getProjectIconChoices('🚀');

  assert.equal(choices.filter((choice) => choice.value === '🚀').length, 1);
  assert.ok(choices.every((choice) => !choice.isLegacy));
});
