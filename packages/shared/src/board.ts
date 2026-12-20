import { parseBoardFile } from './artifacts';
import type { BoardBlock, BoardEdge, BoardFile } from './artifacts';
import { normalizeTag } from './content';
import { createArtifactId } from './naming';

export type BoardBlockPatch = Partial<
  Pick<BoardBlock, 'x' | 'y' | 'w' | 'h' | 'content' | 'ref' | 'tags'>
>;

export interface BoardWithBlock {
  board: BoardFile;
  blockId: string;
}

export interface BoardWithEdge {
  board: BoardFile;
  edgeId: string;
}

export const BOARD_BLOCK_MIN_WIDTH = 120;
export const BOARD_BLOCK_MIN_HEIGHT = 64;
export const BOARD_BLOCK_DEFAULTS = {
  text: { w: 260, h: 140 },
  'note-ref': { w: 260, h: 110 },
  image: { w: 280, h: 180 }
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function uniqueId(prefix: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let candidate = createArtifactId(prefix);
  while (used.has(candidate)) {
    candidate = createArtifactId(prefix);
  }
  return candidate;
}

function normalizeTags(tags: readonly string[]): string[] {
  const normalized = new Set<string>();
  for (const raw of tags) {
    const tag = normalizeTag(raw);
    if (tag !== null) {
      normalized.add(tag);
    }
  }
  return [...normalized];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Limita o rectângulo aos limites do board fixo e aos tamanhos mínimos. */
function clampRect(
  board: Pick<BoardFile, 'width' | 'height'>,
  rect: { x: number; y: number; w: number; h: number }
): { x: number; y: number; w: number; h: number } {
  const w = clamp(Math.round(rect.w), BOARD_BLOCK_MIN_WIDTH, board.width);
  const h = clamp(Math.round(rect.h), BOARD_BLOCK_MIN_HEIGHT, board.height);
  const x = clamp(Math.round(rect.x), 0, board.width - w);
  const y = clamp(Math.round(rect.y), 0, board.height - h);
  return { x, y, w, h };
}

function replaceBlock(board: BoardFile, blockId: string, block: BoardBlock): BoardFile {
  return {
    ...board,
    blocks: board.blocks.map((entry) => (entry.id === blockId ? block : entry))
  };
}

/** Adiciona um bloco de texto livre. */
export function addTextBlock(
  board: BoardFile,
  placement: { x: number; y: number; w?: number; h?: number }
): BoardWithBlock {
  const blockId = uniqueId(
    'block',
    board.blocks.map((block) => block.id)
  );
  const rect = clampRect(board, {
    x: placement.x,
    y: placement.y,
    w: placement.w ?? BOARD_BLOCK_DEFAULTS.text.w,
    h: placement.h ?? BOARD_BLOCK_DEFAULTS.text.h
  });
  const block: BoardBlock = {
    id: blockId,
    type: 'text',
    ...rect,
    content: '',
    tags: []
  };
  return {
    board: { ...board, blocks: [...board.blocks, block] },
    blockId
  };
}

/** Adiciona um bloco que referencia uma nota do projeto. */
export function addNoteRefBlock(
  board: BoardFile,
  notePath: string,
  placement: { x: number; y: number; w?: number; h?: number }
): BoardWithBlock {
  const ref = notePath.trim();
  if (ref.length === 0) {
    throw new Error('O caminho da nota é obrigatório.');
  }
  const blockId = uniqueId(
    'block',
    board.blocks.map((block) => block.id)
  );
  const rect = clampRect(board, {
    x: placement.x,
    y: placement.y,
    w: placement.w ?? BOARD_BLOCK_DEFAULTS['note-ref'].w,
    h: placement.h ?? BOARD_BLOCK_DEFAULTS['note-ref'].h
  });
  const block: BoardBlock = {
    id: blockId,
    type: 'note-ref',
    ...rect,
    ref,
    tags: []
  };
  return {
    board: { ...board, blocks: [...board.blocks, block] },
    blockId
  };
}

/** Adiciona um bloco de imagem referenciando um anexo já gravado em `anexos/`. */
export function addImageBlock(
  board: BoardFile,
  ref: string,
  rect: { x: number; y: number; w?: number; h?: number }
): BoardWithBlock {
  const cleanRef = ref.trim();
  if (cleanRef.length === 0) {
    throw new Error('O caminho da imagem é obrigatório.');
  }
  const blockId = uniqueId(
    'block',
    board.blocks.map((block) => block.id)
  );
  const clamped = clampRect(board, {
    x: rect.x,
    y: rect.y,
    w: rect.w ?? BOARD_BLOCK_DEFAULTS.image.w,
    h: rect.h ?? BOARD_BLOCK_DEFAULTS.image.h
  });
  const block: BoardBlock = {
    id: blockId,
    type: 'image',
    ...clamped,
    ref: cleanRef,
    tags: []
  };
  return {
    board: { ...board, blocks: [...board.blocks, block] },
    blockId
  };
}

/** Atualiza conteúdo, referência, tags e/ou geometria, mantendo id e tipo. */
export function updateBlock(board: BoardFile, blockId: string, patch: BoardBlockPatch): BoardFile {
  const current = board.blocks.find((block) => block.id === blockId);
  if (current === undefined) {
    return board;
  }

  const next: BoardBlock = { ...current };
  const hasGeometry =
    patch.x !== undefined || patch.y !== undefined || patch.w !== undefined || patch.h !== undefined;
  if (hasGeometry) {
    const rect = clampRect(board, {
      x: patch.x ?? current.x,
      y: patch.y ?? current.y,
      w: patch.w ?? current.w,
      h: patch.h ?? current.h
    });
    next.x = rect.x;
    next.y = rect.y;
    next.w = rect.w;
    next.h = rect.h;
  }
  if (patch.content !== undefined) {
    next.content = patch.content;
  }
  if (patch.ref !== undefined) {
    const ref = patch.ref.trim();
    if (ref.length === 0) {
      delete next.ref;
    } else {
      next.ref = ref;
    }
  }
  if (patch.tags !== undefined) {
    next.tags = normalizeTags(patch.tags);
  }

  return replaceBlock(board, blockId, next);
}

/** Remove o bloco e todas as arestas que o referenciam. */
export function removeBlock(board: BoardFile, blockId: string): BoardFile {
  if (!board.blocks.some((block) => block.id === blockId)) {
    return board;
  }
  return {
    ...board,
    blocks: board.blocks.filter((block) => block.id !== blockId),
    edges: board.edges.filter((edge) => edge.from !== blockId && edge.to !== blockId)
  };
}

/** Cria uma aresta entre dois blocos existentes, sem auto-laço nem duplicação directa. */
export function addEdge(
  board: BoardFile,
  from: string,
  to: string,
  label = ''
): BoardWithEdge | null {
  if (from === to) {
    return null;
  }
  if (
    !board.blocks.some((block) => block.id === from) ||
    !board.blocks.some((block) => block.id === to)
  ) {
    return null;
  }
  if (board.edges.some((edge) => edge.from === from && edge.to === to)) {
    return null;
  }
  const edgeId = uniqueId(
    'edge',
    board.edges.map((edge) => edge.id)
  );
  const edge: BoardEdge = {
    id: edgeId,
    from,
    to,
    label: label.trim()
  };
  return {
    board: { ...board, edges: [...board.edges, edge] },
    edgeId
  };
}

export function updateEdge(board: BoardFile, edgeId: string, patch: { label?: string }): BoardFile {
  if (patch.label === undefined) {
    return board;
  }
  let changed = false;
  const edges = board.edges.map((edge) => {
    if (edge.id !== edgeId) {
      return edge;
    }
    const label = patch.label?.trim() ?? '';
    if (label === edge.label) {
      return edge;
    }
    changed = true;
    return { ...edge, label };
  });
  return changed ? { ...board, edges } : board;
}

export function removeEdge(board: BoardFile, edgeId: string): BoardFile {
  const edges = board.edges.filter((edge) => edge.id !== edgeId);
  return edges.length === board.edges.length ? board : { ...board, edges };
}

function mergeBlock(
  rawBlock: Record<string, unknown> | undefined,
  block: BoardBlock
): Record<string, unknown> {
  const merged: Record<string, unknown> = {
    ...(rawBlock ?? {}),
    id: block.id,
    type: block.type,
    x: block.x,
    y: block.y,
    w: block.w,
    h: block.h,
    tags: [...block.tags]
  };
  if (block.content !== undefined) {
    merged.content = block.content;
  } else {
    delete merged.content;
  }
  if (block.ref !== undefined) {
    merged.ref = block.ref;
  } else {
    delete merged.ref;
  }
  return merged;
}

function mergeEdge(
  rawEdge: Record<string, unknown> | undefined,
  edge: BoardEdge
): Record<string, unknown> {
  return {
    ...(rawEdge ?? {}),
    id: edge.id,
    from: edge.from,
    to: edge.to,
    label: edge.label
  };
}

function mergeBoardRaw(rawRoot: Record<string, unknown>, next: BoardFile): Record<string, unknown> {
  const rawBlocks = new Map<string, Record<string, unknown>>();
  if (Array.isArray(rawRoot.blocks)) {
    for (const entry of rawRoot.blocks) {
      if (isRecord(entry) && typeof entry.id === 'string') {
        rawBlocks.set(entry.id, entry);
      }
    }
  }
  const rawEdges = new Map<string, Record<string, unknown>>();
  if (Array.isArray(rawRoot.edges)) {
    for (const entry of rawRoot.edges) {
      if (isRecord(entry) && typeof entry.id === 'string') {
        rawEdges.set(entry.id, entry);
      }
    }
  }

  return {
    ...rawRoot,
    id: next.id,
    title: next.title,
    width: next.width,
    height: next.height,
    blocks: next.blocks.map((block) => mergeBlock(rawBlocks.get(block.id), block)),
    edges: next.edges.map((edge) => mergeEdge(rawEdges.get(edge.id), edge))
  };
}

/**
 * Aplica uma mutação pura a um `.board.json` em bruto preservando campos
 * desconhecidos de topo, blocos e arestas. Devolve o JSON formatado ou null
 * se a entrada/saída não corresponder ao schema conhecido.
 */
export function applyBoardMutation(
  rawJson: string,
  mutate: (board: BoardFile) => BoardFile
): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) {
    return null;
  }
  const current = parseBoardFile(parsed);
  if (current === null) {
    return null;
  }

  let next: BoardFile;
  try {
    next = mutate(current);
  } catch {
    return null;
  }
  if (parseBoardFile(next) === null) {
    return null;
  }

  const merged = mergeBoardRaw(parsed, next);
  if (parseBoardFile(merged) === null) {
    return null;
  }
  return `${JSON.stringify(merged, null, 2)}\n`;
}
