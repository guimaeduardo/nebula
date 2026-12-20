import { ptBR } from './i18n/catalog.ts';

/**
 * Microcopy PT-BR base compatível com os consumidores existentes.
 * Novos componentes devem consumir o catálogo tipado em `lib/i18n`.
 */
export const copy = {
  starMap: ptBR.starMap,
  probe: ptBR.probe,
  sector: ptBR.sector
} as const;
