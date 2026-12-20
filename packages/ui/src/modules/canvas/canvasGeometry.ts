export interface CanvasPoint {
  x: number;
  y: number;
}

export interface CanvasRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface EdgeGeometry {
  path: string;
  labelX: number;
  labelY: number;
  start: CanvasPoint;
  end: CanvasPoint;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function clampCanvasValue(value: number, min: number, max: number): number {
  return clamp(value, min, max);
}

/** Calcula a curva entre dois blocos, escolhendo o lado mais próximo de cada um. */
export function computeEdgeGeometry(from: CanvasRect, to: CanvasRect): EdgeGeometry {
  const fromCenter = { x: from.x + from.w / 2, y: from.y + from.h / 2 };
  const toCenter = { x: to.x + to.w / 2, y: to.y + to.h / 2 };
  const dx = toCenter.x - fromCenter.x;
  const dy = toCenter.y - fromCenter.y;

  let start: CanvasPoint;
  let end: CanvasPoint;
  let c1: CanvasPoint;
  let c2: CanvasPoint;

  if (Math.abs(dx) >= Math.abs(dy)) {
    const direction = dx >= 0 ? 1 : -1;
    start = {
      x: direction > 0 ? from.x + from.w : from.x,
      y: fromCenter.y
    };
    end = {
      x: direction > 0 ? to.x : to.x + to.w,
      y: toCenter.y
    };
    const offset = Math.max(36, Math.abs(end.x - start.x) * 0.45);
    c1 = { x: start.x + direction * offset, y: start.y };
    c2 = { x: end.x - direction * offset, y: end.y };
  } else {
    const direction = dy >= 0 ? 1 : -1;
    start = {
      x: fromCenter.x,
      y: direction > 0 ? from.y + from.h : from.y
    };
    end = {
      x: toCenter.x,
      y: direction > 0 ? to.y : to.y + to.h
    };
    const offset = Math.max(36, Math.abs(end.y - start.y) * 0.45);
    c1 = { x: start.x, y: start.y + direction * offset };
    c2 = { x: end.x, y: end.y - direction * offset };
  }

  const labelX = (start.x + 3 * c1.x + 3 * c2.x + end.x) / 8;
  const labelY = (start.y + 3 * c1.y + 3 * c2.y + end.y) / 8;

  return {
    path: `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`,
    labelX,
    labelY,
    start,
    end
  };
}

/** Curva simples usada durante a criação de uma nova ligação. */
export function computePreviewPath(from: CanvasRect, to: CanvasPoint): string {
  const start = { x: from.x + from.w, y: from.y + from.h / 2 };
  const direction = to.x >= start.x ? 1 : -1;
  const offset = Math.max(30, Math.abs(to.x - start.x) * 0.4);
  return `M ${start.x} ${start.y} C ${start.x + direction * offset} ${start.y}, ${to.x - direction * offset} ${to.y}, ${to.x} ${to.y}`;
}
