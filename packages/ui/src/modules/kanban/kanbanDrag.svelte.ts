import type { CardColor } from '@nebula/shared';

export type DragSource =
  | { kind: 'card'; cardId: string; columnId: string }
  | { kind: 'column'; columnId: string };

export type DropTarget =
  | { kind: 'card'; columnId: string; beforeCardId: string | null }
  | { kind: 'column'; beforeColumnId: string | null };

export interface DragPreview {
  title: string;
  width: number;
  height: number;
  color?: CardColor | null;
}

export type DropHandler = (source: DragSource, target: DropTarget) => void;

interface DragCandidate {
  source: DragSource;
  pointerId: number;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  preview: DragPreview;
  onDrop: DropHandler;
  captureEl: HTMLElement;
}

const DRAG_THRESHOLD_PX = 5;
const EDGE_SCROLL_PX = 52;
const MAX_SCROLL_STEP = 16;

function stepFor(distance: number): number {
  const ratio = Math.min(1, distance / EDGE_SCROLL_PX);
  return Math.max(2, Math.round(ratio * MAX_SCROLL_STEP));
}

/**
 * Drag-and-drop por Pointer Events. O preview é movido apenas com
 * `transform: translate3d` e o DOM não é reordenado durante o arrasto.
 */
export class KanbanDragController {
  active = $state(false);
  source = $state<DragSource | null>(null);
  target = $state<DropTarget | null>(null);
  preview = $state<DragPreview | null>(null);
  previewX = $state(0);
  previewY = $state(0);

  private candidate: DragCandidate | null = null;
  private boardEl: HTMLElement | null = null;
  private rafId: number | null = null;
  private lastX = 0;
  private lastY = 0;

  begin(
    event: PointerEvent,
    source: DragSource,
    dragEl: HTMLElement,
    preview: DragPreview,
    onDrop: DropHandler
  ): void {
    if (this.candidate !== null) {
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }

    const rect = dragEl.getBoundingClientRect();
    this.candidate = {
      source,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      preview,
      onDrop,
      captureEl: dragEl
    };
    try {
      dragEl.setPointerCapture(event.pointerId);
    } catch {
      // Captura indisponível (por exemplo, ponteiro sintético): os listeners globais continuam.
    }
    this.boardEl = dragEl.closest<HTMLElement>('[data-kanban-board]');
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.previewX = rect.left;
    this.previewY = rect.top;

    window.addEventListener('pointermove', this.handleMove, { passive: false });
    window.addEventListener('pointerup', this.handleUp);
    window.addEventListener('pointercancel', this.handleCancel);
    window.addEventListener('blur', this.handleCancel);
    window.addEventListener('keydown', this.handleKeydown);
  }

  cancel(): void {
    this.cleanup();
  }

  private handleMove = (event: PointerEvent): void => {
    const candidate = this.candidate;
    if (candidate === null || event.pointerId !== candidate.pointerId) {
      return;
    }

    this.lastX = event.clientX;
    this.lastY = event.clientY;

    if (!this.active) {
      const dx = event.clientX - candidate.startX;
      const dy = event.clientY - candidate.startY;
      if (dx * dx + dy * dy < DRAG_THRESHOLD_PX * DRAG_THRESHOLD_PX) {
        return;
      }
      this.active = true;
      this.source = candidate.source;
      this.preview = candidate.preview;
      this.startLoop();
    }

    event.preventDefault();
    this.previewX = event.clientX - candidate.offsetX;
    this.previewY = event.clientY - candidate.offsetY;
    this.updateTarget();
  };

  private handleUp = (event: PointerEvent): void => {
    const candidate = this.candidate;
    if (candidate === null || event.pointerId !== candidate.pointerId) {
      return;
    }
    if (!this.active) {
      this.cleanup();
      return;
    }

    const source = this.source;
    const target = this.target;
    const onDrop = candidate.onDrop;
    this.cleanup();
    if (source !== null && target !== null) {
      onDrop(source, target);
    }
  };

  private handleCancel = (): void => {
    this.cleanup();
  };

  private handleKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cleanup();
    }
  };

  private startLoop(): void {
    if (this.rafId !== null) {
      return;
    }
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = (): void => {
    this.rafId = null;
    if (!this.active) {
      return;
    }
    this.scrollNearEdges();
    this.updateTarget();
    this.rafId = requestAnimationFrame(this.tick);
  };

  private cleanup(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    const candidate = this.candidate;
    if (candidate !== null) {
      try {
        if (candidate.captureEl.hasPointerCapture(candidate.pointerId)) {
          candidate.captureEl.releasePointerCapture(candidate.pointerId);
        }
      } catch {
        // Ignora falhas de libertação de captura.
      }
    }
    window.removeEventListener('pointermove', this.handleMove);
    window.removeEventListener('pointerup', this.handleUp);
    window.removeEventListener('pointercancel', this.handleCancel);
    window.removeEventListener('blur', this.handleCancel);
    window.removeEventListener('keydown', this.handleKeydown);

    this.candidate = null;
    this.boardEl = null;
    this.active = false;
    this.source = null;
    this.target = null;
    this.preview = null;
  }

  private setTarget(next: DropTarget | null): void {
    const current = this.target;
    if (current === null && next === null) {
      return;
    }
    if (current !== null && next !== null && current.kind === next.kind) {
      if (
        current.kind === 'card' &&
        next.kind === 'card' &&
        current.columnId === next.columnId &&
        current.beforeCardId === next.beforeCardId
      ) {
        return;
      }
      if (
        current.kind === 'column' &&
        next.kind === 'column' &&
        current.beforeColumnId === next.beforeColumnId
      ) {
        return;
      }
    }
    this.target = next;
  }

  private updateTarget(): void {
    const board = this.boardEl;
    const source = this.source;
    if (!this.active || board === null || source === null) {
      this.setTarget(null);
      return;
    }

    const surface = board.getBoundingClientRect();
    if (
      this.lastX < surface.left - 48 ||
      this.lastX > surface.right + 48 ||
      this.lastY < surface.top - 48 ||
      this.lastY > surface.bottom + 48
    ) {
      this.setTarget(null);
      return;
    }

    const columns = [...board.querySelectorAll<HTMLElement>('[data-kanban-column]')];

    if (source.kind === 'card') {
      const column = this.pickColumn(columns);
      const columnId = column?.dataset.kanbanColumn;
      if (column === undefined || columnId === undefined) {
        this.setTarget(null);
        return;
      }

      const cards = [...column.querySelectorAll<HTMLElement>('[data-kanban-card]')].filter(
        (el) => el.dataset.kanbanCard !== source.cardId
      );
      let beforeCardId: string | null = null;
      for (const el of cards) {
        const rect = el.getBoundingClientRect();
        if (this.lastY < rect.top + rect.height / 2) {
          beforeCardId = el.dataset.kanbanCard ?? null;
          break;
        }
      }
      this.setTarget({ kind: 'card', columnId, beforeCardId });
      return;
    }

    const remaining = columns.filter((el) => el.dataset.kanbanColumn !== source.columnId);
    let beforeColumnId: string | null = null;
    for (const el of remaining) {
      const rect = el.getBoundingClientRect();
      if (this.lastX < rect.left + rect.width / 2) {
        beforeColumnId = el.dataset.kanbanColumn ?? null;
        break;
      }
    }
    this.setTarget({ kind: 'column', beforeColumnId });
  }

  private pickColumn(columns: HTMLElement[]): HTMLElement | undefined {
    let xMatch: HTMLElement | undefined;
    let nearest: { el: HTMLElement; distance: number } | null = null;

    for (const el of columns) {
      const rect = el.getBoundingClientRect();
      if (this.lastX >= rect.left && this.lastX <= rect.right) {
        if (this.lastY >= rect.top && this.lastY <= rect.bottom) {
          return el;
        }
        if (xMatch === undefined) {
          xMatch = el;
        }
      }
      const distance =
        this.lastX < rect.left
          ? rect.left - this.lastX
          : this.lastX > rect.right
            ? this.lastX - rect.right
            : 0;
      if (nearest === null || distance < nearest.distance) {
        nearest = { el, distance };
      }
    }

    return xMatch ?? nearest?.el;
  }

  private findColumn(columnId: string): HTMLElement | undefined {
    const board = this.boardEl;
    if (board === null) {
      return undefined;
    }
    return [...board.querySelectorAll<HTMLElement>('[data-kanban-column]')].find(
      (el) => el.dataset.kanbanColumn === columnId
    );
  }

  private scrollNearEdges(): void {
    const board = this.boardEl;
    if (board === null) {
      return;
    }

    const surface = board.getBoundingClientRect();
    if (this.lastX < surface.left + EDGE_SCROLL_PX && board.scrollLeft > 0) {
      board.scrollLeft -= stepFor(surface.left + EDGE_SCROLL_PX - this.lastX);
    } else if (this.lastX > surface.right - EDGE_SCROLL_PX) {
      board.scrollLeft += stepFor(this.lastX - (surface.right - EDGE_SCROLL_PX));
    }

    const source = this.source;
    const target = this.target;
    if (source?.kind !== 'card' || target?.kind !== 'card') {
      return;
    }
    const column = this.findColumn(target.columnId);
    const list = column?.querySelector<HTMLElement>('[data-kanban-card-list]');
    if (list === null || list === undefined) {
      return;
    }
    const listRect = list.getBoundingClientRect();
    if (this.lastY < listRect.top + EDGE_SCROLL_PX && list.scrollTop > 0) {
      list.scrollTop -= stepFor(listRect.top + EDGE_SCROLL_PX - this.lastY);
    } else if (this.lastY > listRect.bottom - EDGE_SCROLL_PX) {
      list.scrollTop += stepFor(this.lastY - (listRect.bottom - EDGE_SCROLL_PX));
    }
  }
}
