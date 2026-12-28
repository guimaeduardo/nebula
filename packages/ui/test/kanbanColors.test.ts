import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CARD_COLOR_IDS } from '@nebula/shared';
import {
  CARD_CHIP_OVERLAY_ALPHA,
  CARD_COLOR_PALETTES,
  CARD_COUNTER_OVERLAY_ALPHA,
  contrastRatio,
  mixHex,
  polarityForBackground,
  relativeLuminance,
  resolveCardColor,
  type CardColorPalette
} from '../src/lib/themes/cardColors.ts';

const themesCss = readFileSync(new URL('../src/lib/themes/themes.css', import.meta.url), 'utf8');
const cardComponent = readFileSync(
  new URL('../src/modules/kanban/KanbanCard.svelte', import.meta.url),
  'utf8'
);

function cssTokensFor(id: string): Record<string, string> {
  const block = new RegExp(`\\[data-card-color='${id}'\\]\\s*\\{([^}]*)\\}`).exec(themesCss)?.[1];
  assert.ok(block, `bloco CSS ausente para ${id}`);
  const tokens: Record<string, string> = {};
  for (const match of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    const name = match[1];
    const value = match[2];
    if (name !== undefined && value !== undefined) {
      tokens[name] = value.trim().replace(/\s+/g, ' ');
    }
  }
  return tokens;
}

const tokenMap: Array<[Exclude<keyof CardColorPalette, 'id' | 'polarity' | 'chipBg' | 'counterBg'>, string]> = [
  ['bg', '--card-bg'],
  ['border', '--card-border'],
  ['text', '--card-text'],
  ['link', '--card-link'],
  ['chipText', '--card-chip-text'],
  ['counterText', '--card-counter-text'],
  ['drag', '--card-drag']
];

test('resolveCardColor cobre a paleta viva e faz fallback de IDs legados/inválidos', () => {
  for (const id of CARD_COLOR_IDS) {
    assert.equal(resolveCardColor(id)?.id, id);
    assert.equal(resolveCardColor(id)?.polarity, CARD_COLOR_PALETTES[id].polarity);
  }
  for (const legacy of ['void', 'zenith', 'abyss', 'emerald', 'mars', 'supernova']) {
    assert.equal(resolveCardColor(legacy), null, `legado ${legacy} deve ficar sem cor`);
    assert.equal(themesCss.includes(`[data-card-color='${legacy}']`), false);
  }
  for (const invalid of [undefined, null, '', 'roxo', 'red ', 'RED', 42]) {
    assert.equal(resolveCardColor(invalid), null);
  }
});

test('polaridade explícita acompanha a melhor leitura da superfície', () => {
  const expectedPolarity: Record<string, 'light' | 'dark'> = {
    red: 'dark',
    orange: 'light',
    yellow: 'light',
    green: 'light',
    teal: 'light',
    blue: 'dark',
    purple: 'dark',
    pink: 'dark',
    slate: 'dark',
    cyan: 'dark',
    mint: 'dark',
    amber: 'dark',
    lavender: 'dark'
  };
  for (const id of CARD_COLOR_IDS) {
    const palette = CARD_COLOR_PALETTES[id];
    assert.equal(palette.polarity, expectedPolarity[id]);
    assert.equal(palette.polarity, polarityForBackground(palette.bg));
  }
  assert.equal(relativeLuminance('#ffffff'), 1);
  assert.equal(relativeLuminance('#000000'), 0);
});

test('contraste WCAG válido em texto, links, chips, contadores e drag', () => {
  for (const id of CARD_COLOR_IDS) {
    const palette = CARD_COLOR_PALETTES[id];
    assert.ok(
      contrastRatio(palette.text, palette.bg) >= 4.5,
      `${id}: texto principal deveria atingir WCAG AA`
    );
    assert.ok(
      contrastRatio(palette.link, palette.bg) >= 4.5,
      `${id}: links deveriam atingir WCAG AA`
    );
    assert.ok(
      contrastRatio(palette.chipText, palette.chipBg) >= 4.5,
      `${id}: chips #tag deveriam atingir WCAG AA`
    );
    assert.ok(
      contrastRatio(palette.counterText, palette.counterBg) >= 4.5,
      `${id}: contador deveria atingir WCAG AA`
    );
    assert.ok(
      contrastRatio(palette.drag, palette.bg) >= 4.5,
      `${id}: ícone de drag deveria atingir WCAG AA`
    );
  }
});

test('chips e contadores usam overlays discretos compatíveis com a polaridade', () => {
  assert.equal(mixHex('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(CARD_CHIP_OVERLAY_ALPHA, 0.16);
  assert.equal(CARD_COUNTER_OVERLAY_ALPHA, 0.12);

  const chipOverlay = `color-mix(in srgb, var(--card-text) ${CARD_CHIP_OVERLAY_ALPHA * 100}%, transparent)`;
  const counterOverlay = `color-mix(in srgb, var(--card-text) ${CARD_COUNTER_OVERLAY_ALPHA * 100}%, transparent)`;

  for (const id of CARD_COLOR_IDS) {
    const palette = CARD_COLOR_PALETTES[id];
    assert.equal(palette.chipBg, mixHex(palette.bg, palette.text, CARD_CHIP_OVERLAY_ALPHA));
    assert.equal(palette.counterBg, mixHex(palette.bg, palette.text, CARD_COUNTER_OVERLAY_ALPHA));

    const tokens = cssTokensFor(id);
    assert.equal(tokens['--card-chip-bg'], chipOverlay, `${id}: overlay de chip`);
    assert.equal(tokens['--card-counter-bg'], counterOverlay, `${id}: overlay de contador`);
  }
});

test('tokens CSS correspondem às paletas e o card mantém fallback do tema', () => {
  for (const id of CARD_COLOR_IDS) {
    const palette = CARD_COLOR_PALETTES[id];
    const tokens = cssTokensFor(id);
    for (const [property, cssVariable] of tokenMap) {
      assert.equal(tokens[cssVariable], palette[property], `${id}: ${cssVariable}`);
    }
  }
  assert.match(cardComponent, /var\(--card-bg,\s*var\(--bg-elevated\)\)/);
  assert.match(cardComponent, /var\(--card-border,\s*var\(--border-subtle\)\)/);
  assert.match(cardComponent, /var\(--card-text,\s*var\(--text-primary\)\)/);
  assert.match(cardComponent, /var\(--card-link,\s*var\(--accent\)\)/);
  assert.match(cardComponent, /var\(--card-chip-bg,\s*var\(--bg-accent-soft\)\)/);
  assert.match(cardComponent, /var\(--card-chip-text,\s*var\(--accent\)\)/);
  assert.match(cardComponent, /var\(--card-counter-bg,\s*var\(--bg-input\)\)/);
  assert.match(cardComponent, /var\(--card-counter-text,\s*var\(--text-muted\)\)/);
  assert.match(cardComponent, /var\(--card-drag,\s*var\(--text-muted\)\)/);
});
