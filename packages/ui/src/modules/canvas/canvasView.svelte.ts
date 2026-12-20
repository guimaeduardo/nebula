import { tick } from 'svelte';
import type { CanvasPoint } from './canvasGeometry';

export const CANVAS_MIN_ZOOM = 0.2;
export const CANVAS_MAX_ZOOM = 2;
export const CANVAS_VIEW_PADDING = 48;

/**
 * Estado local da viewport do canvas. Pan usa a rolagem nativa do contentor;
 * zoom aplica escala ao mundo fixo, ancorada no cursor quando disponível.
 */
export class CanvasViewportController {
  zoom = $state(1);

  private viewportEl: HTMLElement | null = null;
  private worldEl: HTMLElement | null = null;

  attach(viewportEl: HTMLElement | null, worldEl: HTMLElement | null): void {
    this.viewportEl = viewportEl;
    this.worldEl = worldEl;
  }

  detach(): void {
    this.viewportEl = null;
    this.worldEl = null;
  }

  toBoard(clientX: number, clientY: number): CanvasPoint | null {
    const world = this.worldEl;
    if (world === null) {
      return null;
    }
    const rect = world.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / this.zoom,
      y: (clientY - rect.top) / this.zoom
    };
  }

  visibleCenter(): CanvasPoint | null {
    const viewport = this.viewportEl;
    if (viewport === null) {
      return null;
    }
    const rect = viewport.getBoundingClientRect();
    return this.toBoard(rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  /**
   * Abre o board em 100%, centrando a viewport no retângulo que contém os
   * blocos existentes (ou no centro do board quando ainda está vazio).
   */
  async showInitial(
    width: number,
    height: number,
    blocks: readonly { x: number; y: number; w: number; h: number }[]
  ): Promise<void> {
    const viewport = this.viewportEl;
    if (viewport === null) {
      return;
    }
    this.zoom = 1;
    await tick();

    let centerX = width / 2;
    let centerY = height / 2;
    if (blocks.length > 0) {
      let minX = Number.POSITIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (const block of blocks) {
        minX = Math.min(minX, block.x);
        minY = Math.min(minY, block.y);
        maxX = Math.max(maxX, block.x + block.w);
        maxY = Math.max(maxY, block.y + block.h);
      }
      centerX = (minX + maxX) / 2;
      centerY = (minY + maxY) / 2;
    }

    viewport.scrollLeft = CANVAS_VIEW_PADDING + centerX - viewport.clientWidth / 2;
    viewport.scrollTop = CANVAS_VIEW_PADDING + centerY - viewport.clientHeight / 2;
  }

  async fit(width: number, height: number): Promise<void> {
    const viewport = this.viewportEl;
    if (viewport === null) {
      return;
    }
    const availableWidth = Math.max(80, viewport.clientWidth - CANVAS_VIEW_PADDING * 2);
    const availableHeight = Math.max(80, viewport.clientHeight - CANVAS_VIEW_PADDING * 2);
    const next = Math.min(
      CANVAS_MAX_ZOOM,
      Math.max(CANVAS_MIN_ZOOM, Math.min(availableWidth / width, availableHeight / height))
    );
    this.zoom = next;
    await tick();
    viewport.scrollLeft = 0;
    viewport.scrollTop = 0;
  }

  async zoomBy(factor: number, clientX?: number, clientY?: number): Promise<void> {
    await this.setZoom(this.zoom * factor, clientX, clientY);
  }

  async setZoom(nextZoom: number, clientX?: number, clientY?: number): Promise<void> {
    const viewport = this.viewportEl;
    if (viewport === null) {
      return;
    }
    const clamped = Math.min(CANVAS_MAX_ZOOM, Math.max(CANVAS_MIN_ZOOM, nextZoom));
    if (Math.abs(clamped - this.zoom) < 0.0001) {
      return;
    }

    const hasAnchor = clientX !== undefined && clientY !== undefined && this.worldEl !== null;
    const anchor = hasAnchor ? this.toBoard(clientX, clientY) : null;
    const viewportRect = viewport.getBoundingClientRect();
    this.zoom = clamped;
    await tick();

    if (anchor !== null && clientX !== undefined && clientY !== undefined) {
      viewport.scrollLeft =
        CANVAS_VIEW_PADDING +
        anchor.x * this.zoom -
        (clientX - viewportRect.left);
      viewport.scrollTop =
        CANVAS_VIEW_PADDING +
        anchor.y * this.zoom -
        (clientY - viewportRect.top);
    }
  }

  panBy(clientDeltaX: number, clientDeltaY: number, startLeft: number, startTop: number): void {
    const viewport = this.viewportEl;
    if (viewport === null) {
      return;
    }
    viewport.scrollLeft = startLeft - clientDeltaX;
    viewport.scrollTop = startTop - clientDeltaY;
  }
}
