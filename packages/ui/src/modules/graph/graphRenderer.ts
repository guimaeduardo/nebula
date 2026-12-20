import type { GraphEdge, GraphNode, GraphNodeKind } from '@nebula/core-indexer';
import type { SimulationNode } from './graphSimulation';

export interface GraphCamera {
  centerX: number;
  centerY: number;
  zoom: number;
}

export interface GraphPalette {
  bgApp: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  warning: string;
  success: string;
  borderStrong: string;
  focusRing: string;
  fontSans: string;
}

export interface GraphRenderInput {
  nodes: readonly GraphNode[];
  edges: readonly GraphEdge[];
  simulationNodes: readonly SimulationNode[];
  camera: GraphCamera;
  width: number;
  height: number;
  palette: GraphPalette;
  focusIds: ReadonlySet<string> | null;
  selectedId: string | null;
  hoveredId: string | null;
  draggingId: string | null;
  reducedMotion: boolean;
}

export const MIN_ZOOM = 0.14;
export const MAX_ZOOM = 4;

export function readGraphPalette(element: HTMLElement): GraphPalette {
  const style = getComputedStyle(element);
  const read = (name: string): string => style.getPropertyValue(name).trim();
  return {
    bgApp: read('--bg-app'),
    textPrimary: read('--text-primary'),
    textSecondary: read('--text-secondary'),
    textMuted: read('--text-muted'),
    accent: read('--accent'),
    warning: read('--warning'),
    success: read('--success'),
    borderStrong: read('--border-strong'),
    focusRing: read('--focus-ring'),
    fontSans: read('--font-sans')
  };
}

export function worldToScreen(
  point: { x: number; y: number },
  camera: GraphCamera,
  width: number,
  height: number
): { x: number; y: number } {
  return {
    x: (point.x - camera.centerX) * camera.zoom + width / 2,
    y: (point.y - camera.centerY) * camera.zoom + height / 2
  };
}

export function screenToWorld(
  x: number,
  y: number,
  camera: GraphCamera,
  width: number,
  height: number
): { x: number; y: number } {
  return {
    x: (x - width / 2) / camera.zoom + camera.centerX,
    y: (y - height / 2) / camera.zoom + camera.centerY
  };
}

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** Aplica zoom mantendo fixo o ponto do mundo que está sob o cursor. */
export function zoomCameraAt(
  camera: GraphCamera,
  screenX: number,
  screenY: number,
  factor: number,
  width: number,
  height: number
): GraphCamera {
  const nextZoom = clampZoom(camera.zoom * factor);
  if (nextZoom === camera.zoom) {
    return camera;
  }
  const before = screenToWorld(screenX, screenY, camera, width, height);
  const after = {
    x: (screenX - width / 2) / nextZoom,
    y: (screenY - height / 2) / nextZoom
  };
  return {
    centerX: before.x - after.x,
    centerY: before.y - after.y,
    zoom: nextZoom
  };
}

export function fitCamera(
  nodes: readonly Pick<SimulationNode, 'x' | 'y' | 'radius'>[],
  width: number,
  height: number,
  padding = 72
): GraphCamera {
  if (nodes.length === 0 || width <= 0 || height <= 0) {
    return { centerX: 0, centerY: 0, zoom: 1 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    minX = Math.min(minX, node.x - node.radius - 54);
    minY = Math.min(minY, node.y - node.radius - 30);
    maxX = Math.max(maxX, node.x + node.radius + 54);
    maxY = Math.max(maxY, node.y + node.radius + 46);
  }
  const contentWidth = Math.max(1, maxX - minX);
  const contentHeight = Math.max(1, maxY - minY);
  const availableWidth = Math.max(1, width - padding * 2);
  const availableHeight = Math.max(1, height - padding * 2);
  const zoom = clampZoom(Math.min(availableWidth / contentWidth, availableHeight / contentHeight, 1.35));
  return {
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
    zoom
  };
}

export function hitTestNode(
  simulationNodes: readonly SimulationNode[],
  camera: GraphCamera,
  width: number,
  height: number,
  screenX: number,
  screenY: number
): SimulationNode | null {
  let best: SimulationNode | null = null;
  let bestDistance = Infinity;
  for (let index = simulationNodes.length - 1; index >= 0; index -= 1) {
    const node = simulationNodes[index];
    if (node === undefined) {
      continue;
    }
    const screen = worldToScreen(node, camera, width, height);
    const hitRadius = Math.max(12, node.radius * camera.zoom + 5);
    const dx = screen.x - screenX;
    const dy = screen.y - screenY;
    const distance = dx * dx + dy * dy;
    if (distance <= hitRadius * hitRadius && distance < bestDistance) {
      best = node;
      bestDistance = distance;
    }
  }
  return best;
}

function kindColor(kind: GraphNodeKind, palette: GraphPalette): string {
  switch (kind) {
    case 'note':
      return palette.accent;
    case 'kanban':
      return palette.warning;
    case 'board':
      return palette.success;
  }
}

function drawNodeShape(
  ctx: CanvasRenderingContext2D,
  kind: GraphNodeKind,
  x: number,
  y: number,
  radius: number
): void {
  ctx.beginPath();
  if (kind === 'note') {
    ctx.arc(x, y, radius, 0, Math.PI * 2);
  } else if (kind === 'kanban') {
    const side = radius * 1.72;
    ctx.roundRect(x - side / 2, y - side / 2, side, side, Math.min(7, radius * 0.7));
  } else {
    const diamond = radius * 1.28;
    ctx.moveTo(x, y - diamond);
    ctx.lineTo(x + diamond, y);
    ctx.lineTo(x, y + diamond);
    ctx.lineTo(x - diamond, y);
    ctx.closePath();
  }
}

function truncateLabel(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) {
    return text;
  }
  let end = text.length;
  while (end > 1) {
    end -= 1;
    const candidate = `${text.slice(0, end)}…`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      return candidate;
    }
  }
  return '…';
}

function isStructural(edge: GraphEdge): boolean {
  return edge.kinds.some((kind) => kind !== 'wikilink');
}

export function drawGraph(ctx: CanvasRenderingContext2D, input: GraphRenderInput): void {
  const {
    nodes,
    edges,
    simulationNodes,
    camera,
    width,
    height,
    palette,
    focusIds,
    selectedId,
    hoveredId,
    draggingId
  } = input;

  ctx.clearRect(0, 0, width, height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const simById = new Map(simulationNodes.map((node) => [node.id, node]));
  const margin = 140;

  for (const edge of edges) {
    const a = simById.get(edge.a);
    const b = simById.get(edge.b);
    if (a === undefined || b === undefined) {
      continue;
    }
    const screenA = worldToScreen(a, camera, width, height);
    const screenB = worldToScreen(b, camera, width, height);
    if (
      Math.max(screenA.x, screenB.x) < -margin ||
      Math.min(screenA.x, screenB.x) > width + margin ||
      Math.max(screenA.y, screenB.y) < -margin ||
      Math.min(screenA.y, screenB.y) > height + margin
    ) {
      continue;
    }

    const active = focusIds === null || (focusIds.has(edge.a) && focusIds.has(edge.b));
    ctx.save();
    ctx.globalAlpha = active ? 0.52 : 0.1;
    ctx.strokeStyle = palette.borderStrong;
    ctx.lineWidth = Math.min(3, 1 + Math.log2(edge.count + 1) * 0.4);
    if (isStructural(edge)) {
      ctx.setLineDash([5, 5]);
    }
    ctx.beginPath();
    ctx.moveTo(screenA.x, screenA.y);
    ctx.lineTo(screenB.x, screenB.y);
    ctx.stroke();
    ctx.restore();
  }

  for (const node of nodes) {
    const sim = simById.get(node.id);
    if (sim === undefined) {
      continue;
    }
    const screen = worldToScreen(sim, camera, width, height);
    const radius = Math.max(2.5, sim.radius * camera.zoom);
    if (
      screen.x < -margin ||
      screen.x > width + margin ||
      screen.y < -margin ||
      screen.y > height + margin
    ) {
      continue;
    }

    const focused = focusIds === null || focusIds.has(node.id);
    const selected = selectedId === node.id;
    const hovered = hoveredId === node.id;
    const dragging = draggingId === node.id;

    ctx.save();
    ctx.globalAlpha = focused ? 1 : 0.2;
    drawNodeShape(ctx, node.kind, screen.x, screen.y, radius);
    ctx.fillStyle = kindColor(node.kind, palette);
    ctx.fill();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = palette.bgApp;
    ctx.stroke();

    if (selected || hovered || dragging) {
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, radius + 4.5, 0, Math.PI * 2);
      ctx.lineWidth = selected ? 2 : 1.5;
      ctx.strokeStyle = palette.focusRing;
      ctx.stroke();
    }
    ctx.restore();
  }

  const zoom = camera.zoom;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `500 12px ${palette.fontSans}`;
  for (const node of nodes) {
    const sim = simById.get(node.id);
    if (sim === undefined) {
      continue;
    }
    const screen = worldToScreen(sim, camera, width, height);
    const radius = Math.max(2.5, sim.radius * camera.zoom);
    if (
      screen.x < -80 ||
      screen.x > width + 80 ||
      screen.y < -40 ||
      screen.y > height + 40
    ) {
      continue;
    }

    const focused = focusIds === null || focusIds.has(node.id);
    const isSelected = selectedId === node.id;
    const isHovered = hoveredId === node.id;
    const important =
      isSelected ||
      isHovered ||
      draggingId === node.id ||
      (focusIds !== null && focusIds.has(node.id));
    const showLabel =
      important ||
      (zoom >= 0.9 && node.degree > 0) ||
      (zoom >= 0.55 && node.degree >= 3) ||
      (zoom >= 1.35 && nodes.length <= 160);
    if (!showLabel) {
      continue;
    }

    const label = truncateLabel(ctx, node.title, 172);
    const labelX = screen.x;
    const labelY = screen.y + radius + 9;
    ctx.save();
    ctx.globalAlpha = focused ? (isSelected || isHovered ? 1 : 0.86) : 0.2;
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = palette.bgApp;
    ctx.strokeText(label, labelX, labelY);
    ctx.fillStyle = isSelected || isHovered ? palette.textPrimary : palette.textSecondary;
    ctx.fillText(label, labelX, labelY);
    ctx.restore();
  }
  ctx.restore();
}
