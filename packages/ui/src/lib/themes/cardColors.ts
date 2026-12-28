import { isCardColor, type CardColor } from '@nebula/shared';

/** Polaridade da superfície: `dark` = fundo escuro com texto claro; `light` = fundo claro com texto escuro. */
export type CardColorPolarity = 'dark' | 'light';

export interface CardColorPalette {
  id: CardColor;
  polarity: CardColorPolarity;
  bg: string;
  border: string;
  text: string;
  link: string;
  chipBg: string;
  chipText: string;
  counterBg: string;
  counterText: string;
  drag: string;
}

/** Overlay discreto do texto do card sobre o fundo para chips (#tag). */
export const CARD_CHIP_OVERLAY_ALPHA = 0.16;
/** Overlay discreto do texto do card sobre o fundo para contadores/badges. */
export const CARD_COUNTER_OVERLAY_ALPHA = 0.12;

function channelToLinear(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.04045
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4;
}

function parseHexChannels(hex: string): [number, number, number] {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (match === null) {
    throw new Error(`Cor hexadecimal inválida: ${hex}`);
  }
  return [
    Number.parseInt(match[1] ?? '00', 16),
    Number.parseInt(match[2] ?? '00', 16),
    Number.parseInt(match[3] ?? '00', 16)
  ];
}

function channelsToHex(channels: readonly [number, number, number]): string {
  return `#${channels
    .map((value) => Math.round(value).toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Mistura sRGB de `overlayHex` sobre `baseHex` — equivalente ao color-mix com transparência. */
export function mixHex(baseHex: string, overlayHex: string, alpha: number): string {
  const base = parseHexChannels(baseHex);
  const overlay = parseHexChannels(overlayHex);
  const clamped = Math.min(1, Math.max(0, alpha));
  return channelsToHex([
    base[0] * (1 - clamped) + overlay[0] * clamped,
    base[1] * (1 - clamped) + overlay[1] * clamped,
    base[2] * (1 - clamped) + overlay[2] * clamped
  ]);
}

type PaletteSeed = Omit<CardColorPalette, 'chipBg' | 'counterBg'>;

function definePalette(seed: PaletteSeed): CardColorPalette {
  return {
    ...seed,
    chipBg: mixHex(seed.bg, seed.text, CARD_CHIP_OVERLAY_ALPHA),
    counterBg: mixHex(seed.bg, seed.text, CARD_COUNTER_OVERLAY_ALPHA)
  };
}

export const CARD_COLOR_PALETTES: Record<CardColor, CardColorPalette> = {
  red: definePalette({
    id: 'red',
    polarity: 'dark',
    bg: '#b3122a',
    border: '#7d0c1d',
    text: '#fff5f6',
    link: '#ffd6db',
    chipText: '#fff5f6',
    counterText: '#fff5f6',
    drag: '#ffd0d6'
  }),
  orange: definePalette({
    id: 'orange',
    polarity: 'light',
    bg: '#ff922b',
    border: '#d9480f',
    text: '#201205',
    link: '#5c2400',
    chipText: '#201205',
    counterText: '#201205',
    drag: '#4d2a0a'
  }),
  yellow: definePalette({
    id: 'yellow',
    polarity: 'light',
    bg: '#fcc419',
    border: '#c99000',
    text: '#211a00',
    link: '#4d3900',
    chipText: '#211a00',
    counterText: '#211a00',
    drag: '#40320a'
  }),
  green: definePalette({
    id: 'green',
    polarity: 'light',
    bg: '#51cf66',
    border: '#2b8a3e',
    text: '#081c0d',
    link: '#06401a',
    chipText: '#081c0d',
    counterText: '#081c0d',
    drag: '#1e3a24'
  }),
  teal: definePalette({
    id: 'teal',
    polarity: 'light',
    bg: '#20c997',
    border: '#0c8599',
    text: '#031d15',
    link: '#004238',
    chipText: '#031d15',
    counterText: '#031d15',
    drag: '#143c32'
  }),
  blue: definePalette({
    id: 'blue',
    polarity: 'dark',
    bg: '#0f4c9c',
    border: '#0a3570',
    text: '#eff7ff',
    link: '#cfe7ff',
    chipText: '#eff7ff',
    counterText: '#eff7ff',
    drag: '#bcdcff'
  }),
  purple: definePalette({
    id: 'purple',
    polarity: 'dark',
    bg: '#4c2fb0',
    border: '#341f80',
    text: '#f5f1ff',
    link: '#e0d4ff',
    chipText: '#f5f1ff',
    counterText: '#f5f1ff',
    drag: '#d0c1ff'
  }),
  pink: definePalette({
    id: 'pink',
    polarity: 'dark',
    bg: '#a61e4d',
    border: '#751436',
    text: '#fff2f6',
    link: '#ffd0e0',
    chipText: '#fff2f6',
    counterText: '#fff2f6',
    drag: '#ffc9da'
  }),
  slate: definePalette({
    id: 'slate',
    polarity: 'dark',
    bg: '#3b4252',
    border: '#2e3440',
    text: '#eceff4',
    link: '#d8dee9',
    chipText: '#eceff4',
    counterText: '#eceff4',
    drag: '#d8dee9'
  }),
  cyan: definePalette({
    id: 'cyan',
    polarity: 'dark',
    bg: '#075a6d',
    border: '#054757',
    text: '#ecfeff',
    link: '#cffafe',
    chipText: '#ecfeff',
    counterText: '#ecfeff',
    drag: '#a5f3fc'
  }),
  mint: definePalette({
    id: 'mint',
    polarity: 'dark',
    bg: '#155c47',
    border: '#0f4535',
    text: '#effff9',
    link: '#c7f9e5',
    chipText: '#effff9',
    counterText: '#effff9',
    drag: '#a7f3d0'
  }),
  amber: definePalette({
    id: 'amber',
    polarity: 'dark',
    bg: '#784403',
    border: '#593202',
    text: '#fff8e7',
    link: '#ffe7b0',
    chipText: '#fff8e7',
    counterText: '#fff8e7',
    drag: '#fde68a'
  }),
  lavender: definePalette({
    id: 'lavender',
    polarity: 'dark',
    bg: '#584596',
    border: '#403272',
    text: '#f7f3ff',
    link: '#e2d9ff',
    chipText: '#f7f3ff',
    counterText: '#f7f3ff',
    drag: '#d4c7ff'
  })
};

/** Resolve a paleta do card; sem cor (ausente, null, legada ou inválida) devolve null para herdar o tema. */
export function resolveCardColor(color: unknown): CardColorPalette | null {
  return isCardColor(color) ? CARD_COLOR_PALETTES[color] : null;
}

/** Luminância relativa WCAG 2.x de uma cor hexadecimal (#rrggbb). */
export function relativeLuminance(hex: string): number {
  const [red, green, blue] = parseHexChannels(hex);
  return (
    0.2126 * channelToLinear(red) +
    0.7152 * channelToLinear(green) +
    0.0722 * channelToLinear(blue)
  );
}

/** Razão de contraste WCAG 2.x entre duas cores hexadecimais. */
export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Polaridade escolhida automaticamente para uma superfície pela melhor leitura entre texto claro e escuro. */
export function polarityForBackground(hex: string): CardColorPolarity {
  const darkContrast = contrastRatio('#000000', hex);
  const lightContrast = contrastRatio('#ffffff', hex);
  return darkContrast > lightContrast ? 'light' : 'dark';
}
