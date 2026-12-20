import type { GraphEdge, GraphNode } from '@nebula/core-indexer';

export interface SimulationPoint {
  x: number;
  y: number;
}

export interface SimulationNode extends SimulationPoint {
  id: string;
  vx: number;
  vy: number;
  radius: number;
  degree: number;
  pinned: boolean;
}

interface SimulationLink {
  a: number;
  b: number;
  rest: number;
  stiffness: number;
}

interface QuadCell {
  cx: number;
  cy: number;
  half: number;
  mass: number;
  wx: number;
  wy: number;
  points: number[] | null;
  children: QuadCell[] | null;
}

interface SimulationOptions {
  initial?: boolean;
}

const ALPHA_MIN = 0.02;
const ALPHA_DECAY = 0.975;
const REPULSION = 5_200;
const SOFTENING = 180;
const CENTER_GRAVITY = 0.0012;
const DAMPING = 0.8;
const MAX_SPEED = 9;
const COLLISION_PADDING = 12;
const QUAD_THETA = 0.8;
const QUAD_MAX_DEPTH = 14;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function hashString(value: string): number {
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

function nodeRadius(degree: number): number {
  return 6 + Math.min(8, Math.sqrt(degree) * 1.7);
}

function nodeCharge(degree: number): number {
  return 1 + Math.sqrt(degree) * 0.65;
}

function cellKey(x: number, y: number, cellSize: number): string {
  return `${Math.floor(x / cellSize)},${Math.floor(y / cellSize)}`;
}

function buildQuad(
  indices: number[],
  cx: number,
  cy: number,
  half: number,
  depth: number,
  nodes: readonly SimulationNode[],
  charges: readonly number[] | Float64Array
): QuadCell {
  let mass = 0;
  let wx = 0;
  let wy = 0;
  for (const index of indices) {
    const node = nodes[index];
    const charge = charges[index];
    if (node === undefined || charge === undefined) {
      continue;
    }
    mass += charge;
    wx += node.x * charge;
    wy += node.y * charge;
  }

  if (indices.length <= 1 || depth >= QUAD_MAX_DEPTH) {
    return { cx, cy, half, mass, wx, wy, points: indices, children: null };
  }

  const quadrants: number[][] = [[], [], [], []];
  for (const index of indices) {
    const node = nodes[index];
    if (node === undefined) {
      continue;
    }
    const right = node.x >= cx ? 1 : 0;
    const bottom = node.y >= cy ? 1 : 0;
    quadrants[bottom * 2 + right]?.push(index);
  }

  const childHalf = half / 2;
  const children: QuadCell[] = [];
  for (let quadrant = 0; quadrant < 4; quadrant += 1) {
    const bucket = quadrants[quadrant];
    if (bucket === undefined || bucket.length === 0) {
      continue;
    }
    const offsetX = quadrant % 2 === 0 ? -childHalf : childHalf;
    const offsetY = quadrant < 2 ? -childHalf : childHalf;
    children.push(
      buildQuad(bucket, cx + offsetX, cy + offsetY, childHalf, depth + 1, nodes, charges)
    );
  }

  return { cx, cy, half, mass, wx, wy, points: null, children };
}

/**
 * Simulação de forças determinística com repulsão Barnes–Hut, molas nas
 * arestas, colisão de curto alcance e gravidade central. O `alpha` arrefece
 * até zero e só é reaquecido por arraste, filtros ou alterações de topologia.
 */
export class GraphSimulation {
  private nodes: SimulationNode[] = [];
  private links: SimulationLink[] = [];
  private readonly knownPositions = new Map<string, SimulationPoint>();
  private readonly velocityById = new Map<string, SimulationPoint>();
  private alpha = 0;

  constructor(initialPositions: ReadonlyMap<string, SimulationPoint> = new Map()) {
    for (const [id, point] of initialPositions) {
      this.knownPositions.set(id, { x: point.x, y: point.y });
    }
  }

  sync(nodes: readonly GraphNode[], edges: readonly GraphEdge[], options: SimulationOptions = {}): boolean {
    const previousIds = new Set(this.nodes.map((node) => node.id));
    const previousLinks = new Set(
      this.links.map((link) => {
        const a = this.nodes[link.a]?.id ?? '';
        const b = this.nodes[link.b]?.id ?? '';
        return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
      })
    );

    for (const node of this.nodes) {
      this.knownPositions.set(node.id, { x: node.x, y: node.y });
      this.velocityById.set(node.id, { x: node.vx, y: node.vy });
    }

    const nextIds = new Set(nodes.map((node) => node.id));
    const nextLinkKeys = new Set(
      edges.map((edge) => (edge.a < edge.b ? `${edge.a}\u0000${edge.b}` : `${edge.b}\u0000${edge.a}`))
    );

    let topologyChanged = previousIds.size !== nextIds.size;
    if (!topologyChanged) {
      for (const id of nextIds) {
        if (!previousIds.has(id)) {
          topologyChanged = true;
          break;
        }
      }
    }
    if (!topologyChanged) {
      for (const key of nextLinkKeys) {
        if (!previousLinks.has(key)) {
          topologyChanged = true;
          break;
        }
      }
    }

    const neighbors = new Map<string, string[]>();
    for (const edge of edges) {
      const fromA = neighbors.get(edge.a);
      if (fromA) {
        fromA.push(edge.b);
      } else {
        neighbors.set(edge.a, [edge.b]);
      }
      const fromB = neighbors.get(edge.b);
      if (fromB) {
        fromB.push(edge.a);
      } else {
        neighbors.set(edge.b, [edge.a]);
      }
    }

    const activeIds = new Set(nodes.map((node) => node.id));
    const orderedForSeeding = [...nodes].sort(
      (a, b) => b.degree - a.degree || a.id.localeCompare(b.id)
    );
    let spiralIndex = 0;
    for (const node of orderedForSeeding) {
      if (this.knownPositions.has(node.id)) {
        continue;
      }
      const connected = (neighbors.get(node.id) ?? []).find(
        (neighborId) => activeIds.has(neighborId) && this.knownPositions.has(neighborId)
      );
      const hash = hashString(node.id);
      const angle = (hash % 10_000) / 10_000 * Math.PI * 2;
      if (connected !== undefined) {
        const anchor = this.knownPositions.get(connected);
        if (anchor !== undefined) {
          const distance = 86 + (hash % 47);
          this.knownPositions.set(node.id, {
            x: anchor.x + Math.cos(angle) * distance,
            y: anchor.y + Math.sin(angle) * distance
          });
          continue;
        }
      }
      const radius = 54 * Math.sqrt(spiralIndex + 0.7) + (hash % 19);
      const spiralAngle = spiralIndex * GOLDEN_ANGLE;
      this.knownPositions.set(node.id, {
        x: Math.cos(spiralAngle) * radius,
        y: Math.sin(spiralAngle) * radius
      });
      spiralIndex += 1;
    }

    this.nodes = nodes.map((node) => {
      const point = this.knownPositions.get(node.id) ?? { x: 0, y: 0 };
      const velocity = this.velocityById.get(node.id) ?? { x: 0, y: 0 };
      return {
        id: node.id,
        x: point.x,
        y: point.y,
        vx: previousIds.has(node.id) ? velocity.x : 0,
        vy: previousIds.has(node.id) ? velocity.y : 0,
        radius: nodeRadius(node.degree),
        degree: node.degree,
        pinned: false
      };
    });

    const indexById = new Map(this.nodes.map((node, index) => [node.id, index]));
    this.links = [];
    for (const edge of edges) {
      const a = indexById.get(edge.a);
      const b = indexById.get(edge.b);
      if (a === undefined || b === undefined) {
        continue;
      }
      const nodeA = this.nodes[a];
      const nodeB = this.nodes[b];
      if (nodeA === undefined || nodeB === undefined) {
        continue;
      }
      this.links.push({
        a,
        b,
        rest: 96 + nodeA.radius + nodeB.radius + Math.min(24, (edge.count - 1) * 8),
        stiffness: 0.011 + Math.min(3, Math.log2(edge.count + 1)) * 0.003
      });
    }

    if (this.nodes.length === 0) {
      this.alpha = 0;
    } else if (options.initial) {
      this.alpha = 1;
    } else if (topologyChanged) {
      this.reheat(0.24);
    }

    return topologyChanged;
  }

  reheat(amount = 0.3): void {
    if (this.nodes.length > 0) {
      this.alpha = Math.max(this.alpha, amount);
    }
  }

  /** Interrompe a simulação sem alterar posições, usado ao restaurar uma cena em cache. */
  freeze(): void {
    this.alpha = 0;
    for (const node of this.nodes) {
      node.vx = 0;
      node.vy = 0;
      this.velocityById.set(node.id, { x: 0, y: 0 });
    }
  }

  isHot(): boolean {
    return this.alpha > ALPHA_MIN * 0.5 && this.nodes.length > 0;
  }

  getAlpha(): number {
    return this.alpha;
  }

  pin(id: string, point: SimulationPoint | null): void {
    const node = this.nodes.find((entry) => entry.id === id);
    if (node === undefined) {
      return;
    }
    if (point === null) {
      node.pinned = false;
      this.velocityById.set(id, { x: 0, y: 0 });
      this.reheat(0.22);
      return;
    }
    node.pinned = true;
    node.x = point.x;
    node.y = point.y;
    node.vx = 0;
    node.vy = 0;
    this.knownPositions.set(id, { x: point.x, y: point.y });
    this.reheat(0.2);
  }

  positions(): SimulationNode[] {
    return this.nodes;
  }

  getNode(id: string): SimulationNode | null {
    return this.nodes.find((node) => node.id === id) ?? null;
  }

  exportPositions(): Map<string, SimulationPoint> {
    for (const node of this.nodes) {
      this.knownPositions.set(node.id, { x: node.x, y: node.y });
    }
    return new Map([...this.knownPositions].map(([id, point]) => [id, { ...point }]));
  }

  retainPositions(ids: ReadonlySet<string>): void {
    for (const id of this.knownPositions.keys()) {
      if (!ids.has(id)) {
        this.knownPositions.delete(id);
        this.velocityById.delete(id);
      }
    }
  }

  warmup(steps = 36): void {
    for (let step = 0; step < steps; step += 1) {
      this.step();
    }
  }

  settle(maxSteps = 400): void {
    let steps = 0;
    while (this.isHot() && steps < maxSteps) {
      this.step();
      steps += 1;
    }
    this.alpha = 0;
  }

  step(): void {
    const nodes = this.nodes;
    const count = nodes.length;
    if (count === 0 || this.alpha <= 0) {
      return;
    }

    const forceX = new Float64Array(count);
    const forceY = new Float64Array(count);
    const charges = new Float64Array(count);

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let index = 0; index < count; index += 1) {
      const node = nodes[index];
      if (node === undefined) {
        continue;
      }
      charges[index] = nodeCharge(node.degree);
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, node.y);
      maxX = Math.max(maxX, node.x);
      maxY = Math.max(maxY, node.y);
    }

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const half = Math.max(1, maxX - minX, maxY - minY) / 2 + 8;
    const allIndices = Array.from({ length: count }, (_, index) => index);
    const tree = buildQuad(allIndices, centerX, centerY, half, 0, nodes, charges);

    const accumulate = (
      index: number,
      otherX: number,
      otherY: number,
      otherCharge: number
    ): void => {
      const node = nodes[index];
      const charge = charges[index];
      if (node === undefined || charge === undefined) {
        return;
      }
      let dx = node.x - otherX;
      let dy = node.y - otherY;
      let distanceSquared = dx * dx + dy * dy;
      if (distanceSquared < 0.0001) {
        const hash = hashString(node.id);
        dx = Math.cos(hash) * 0.01;
        dy = Math.sin(hash) * 0.01;
        distanceSquared = 0.0001;
      }
      const distance = Math.sqrt(distanceSquared);
      const magnitude =
        (REPULSION * charge * otherCharge) / (distanceSquared + SOFTENING);
      forceX[index] = (forceX[index] ?? 0) + (dx / distance) * magnitude;
      forceY[index] = (forceY[index] ?? 0) + (dy / distance) * magnitude;
    };

    const visit = (index: number, cell: QuadCell): void => {
      if (cell.mass <= 0) {
        return;
      }
      const node = nodes[index];
      if (node === undefined) {
        return;
      }
      if (cell.points !== null) {
        for (const otherIndex of cell.points) {
          if (otherIndex === index) {
            continue;
          }
          const other = nodes[otherIndex];
          const otherCharge = charges[otherIndex];
          if (other !== undefined && otherCharge !== undefined) {
            accumulate(index, other.x, other.y, otherCharge);
          }
        }
        return;
      }
      if (cell.children === null) {
        return;
      }
      const centerMassX = cell.wx / cell.mass;
      const centerMassY = cell.wy / cell.mass;
      const dx = node.x - centerMassX;
      const dy = node.y - centerMassY;
      const distanceSquared = dx * dx + dy * dy;
      const width = cell.half * 2;
      if (width * width < QUAD_THETA * QUAD_THETA * distanceSquared) {
        accumulate(index, centerMassX, centerMassY, cell.mass);
        return;
      }
      for (const child of cell.children) {
        visit(index, child);
      }
    };

    for (let index = 0; index < count; index += 1) {
      visit(index, tree);
    }

    for (const link of this.links) {
      const a = nodes[link.a];
      const b = nodes[link.b];
      if (a === undefined || b === undefined) {
        continue;
      }
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let distance = Math.sqrt(dx * dx + dy * dy);
      if (distance < 0.001) {
        const hash = hashString(a.id) ^ hashString(b.id);
        dx = Math.cos(hash) * 0.5;
        dy = Math.sin(hash) * 0.5;
        distance = 0.5;
      }
      const magnitude = link.stiffness * (distance - link.rest);
      const fx = (dx / distance) * magnitude;
      const fy = (dy / distance) * magnitude;
      forceX[link.a] = (forceX[link.a] ?? 0) + fx;
      forceY[link.a] = (forceY[link.a] ?? 0) + fy;
      forceX[link.b] = (forceX[link.b] ?? 0) - fx;
      forceY[link.b] = (forceY[link.b] ?? 0) - fy;
    }

    const cellSize = 64;
    const grid = new Map<string, number[]>();
    for (let index = 0; index < count; index += 1) {
      const node = nodes[index];
      if (node === undefined) {
        continue;
      }
      const key = cellKey(node.x, node.y, cellSize);
      const bucket = grid.get(key);
      if (bucket) {
        bucket.push(index);
      } else {
        grid.set(key, [index]);
      }
    }
    for (let index = 0; index < count; index += 1) {
      const node = nodes[index];
      if (node === undefined) {
        continue;
      }
      const cellX = Math.floor(node.x / cellSize);
      const cellY = Math.floor(node.y / cellSize);
      for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
        for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
          const bucket = grid.get(`${cellX + offsetX},${cellY + offsetY}`);
          if (bucket === undefined) {
            continue;
          }
          for (const otherIndex of bucket) {
            if (otherIndex <= index) {
              continue;
            }
            const other = nodes[otherIndex];
            if (other === undefined) {
              continue;
            }
            const minDistance = node.radius + other.radius + COLLISION_PADDING;
            let dx = other.x - node.x;
            let dy = other.y - node.y;
            let distance = Math.sqrt(dx * dx + dy * dy);
            if (distance >= minDistance) {
              continue;
            }
            if (distance < 0.001) {
              const hash = hashString(other.id);
              dx = Math.cos(hash);
              dy = Math.sin(hash);
              distance = 1;
            }
            const push = (minDistance - distance) * 0.34;
            const nx = dx / distance;
            const ny = dy / distance;
            forceX[index] = (forceX[index] ?? 0) - nx * push;
            forceY[index] = (forceY[index] ?? 0) - ny * push;
            forceX[otherIndex] = (forceX[otherIndex] ?? 0) + nx * push;
            forceY[otherIndex] = (forceY[otherIndex] ?? 0) + ny * push;
          }
        }
      }
    }

    for (let index = 0; index < count; index += 1) {
      const node = nodes[index];
      if (node === undefined) {
        continue;
      }
      const ax = forceX[index] ?? 0;
      const ay = forceY[index] ?? 0;
      if (node.pinned) {
        node.vx = 0;
        node.vy = 0;
        this.knownPositions.set(node.id, { x: node.x, y: node.y });
        continue;
      }
      let vx = (node.vx + ax * this.alpha - node.x * CENTER_GRAVITY * this.alpha) * DAMPING;
      let vy = (node.vy + ay * this.alpha - node.y * CENTER_GRAVITY * this.alpha) * DAMPING;
      const speed = Math.sqrt(vx * vx + vy * vy);
      if (speed > MAX_SPEED) {
        vx = (vx / speed) * MAX_SPEED;
        vy = (vy / speed) * MAX_SPEED;
      }
      node.vx = vx;
      node.vy = vy;
      node.x += vx;
      node.y += vy;
      this.knownPositions.set(node.id, { x: node.x, y: node.y });
      this.velocityById.set(node.id, { x: vx, y: vy });
    }

    this.alpha *= ALPHA_DECAY;
    if (this.alpha < ALPHA_MIN) {
      this.alpha = 0;
    }
  }
}
