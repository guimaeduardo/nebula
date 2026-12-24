<script lang="ts">
  import { onDestroy, onMount, tick, type Snippet } from 'svelte';
  import { buildLinkResolver } from '@nebula/core-indexer';
  import {
    BOARD_BLOCK_DEFAULTS,
    BOARD_BLOCK_MIN_HEIGHT,
    BOARD_BLOCK_MIN_WIDTH,
    addEdge,
    addNoteRefBlock,
    addTextBlock,
    applyBoardMutation,
    parseBoardFile,
    removeBlock,
    removeEdge,
    updateBlock,
    updateEdge,
    type BoardBlock,
    type BoardBlockPatch,
    type BoardEdge,
    type BoardFile
  } from '@nebula/shared';
  import Icon from '#lib/components/Icon.svelte';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import { toFileDescriptors } from '#lib/workspace/noteOperations.ts';
  import CanvasBlock from './CanvasBlock.svelte';
  import CanvasProperties from './CanvasProperties.svelte';
  import type { CanvasWikilinkResolution } from './canvasWikilinks';
  import {
    clampCanvasValue,
    computeEdgeGeometry,
    computePreviewPath,
    type CanvasRect
  } from './canvasGeometry';
  import {
    CANVAS_VIEW_PADDING,
    CanvasViewportController
  } from './canvasView.svelte.ts';

  interface Notice {
    tone: 'info' | 'error';
    text: string;
  }

  type Selection = { kind: 'block' | 'edge'; id: string } | null;

  interface GestureHandlers {
    move: (event: PointerEvent) => void;
    end: (event: PointerEvent) => void;
    cancel: () => void;
  }

  interface ActiveGesture {
    pointerId: number;
    cleanup: () => void;
  }

  interface DragPreview {
    id: string;
    dx: number;
    dy: number;
  }

  interface ResizePreview {
    id: string;
    w: number;
    h: number;
  }

  interface ConnectPreview {
    path: string;
  }

  interface Props {
    headerAction?: Snippet;
  }

  let { headerAction }: Props = $props();

  const workspace = getWorkspaceController();
  const session = workspace.session;
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);
  const view = new CanvasViewportController();

  const currentPath = $derived(session.selectedPath);
  const selectedFile = $derived(session.selectedFile);

  const rawContent = $derived.by(() => {
    void session.snapshot;
    const path = currentPath;
    return path === null ? null : session.getSourceContent(path);
  });

  const board = $derived.by((): BoardFile | null => {
    const raw = rawContent;
    if (raw === null) {
      return null;
    }
    try {
      return parseBoardFile(JSON.parse(raw));
    } catch {
      return null;
    }
  });

  const noteOptions = $derived.by(() =>
    session.snapshot.files
      .filter((file) => file.kind === 'note')
      .map((file) => ({ path: file.path, title: file.title }))
      .sort((a, b) => a.title.localeCompare(b.title, locale, { sensitivity: 'base' }))
  );
  const completionTags = $derived(session.snapshot.tags.map((entry) => entry.tag));

  const noteTitleByPath = $derived(new Map(noteOptions.map((note) => [note.path, note.title])));
  const linkResolver = $derived(
    buildLinkResolver(toFileDescriptors(session.snapshot.files))
  );

  let viewportEl = $state<HTMLDivElement | null>(null);
  let worldEl = $state<HTMLDivElement | null>(null);
  let fileInputEl = $state<HTMLInputElement | null>(null);

  let selection = $state<Selection>(null);
  let editingId = $state<string | null>(null);
  let editDraft = $state('');
  let dragPreview = $state<DragPreview | null>(null);
  let resizePreview = $state<ResizePreview | null>(null);
  let connectPreview = $state<ConnectPreview | null>(null);
  let panning = $state(false);
  let spaceHeld = $state(false);
  let notePick = $state('');
  let imageBusy = $state(false);

  let notice = $state<Notice | null>(null);
  let noticeTimer: ReturnType<typeof setTimeout> | null = null;
  let activeGesture: ActiveGesture | null = null;
  let lastBlockDown: { id: string; time: number } | null = null;
  let destroyed = false;

  const selectedBlock = $derived.by((): BoardBlock | null => {
    const currentSelection = selection;
    if (currentSelection?.kind !== 'block' || board === null) {
      return null;
    }
    return board.blocks.find((block) => block.id === currentSelection.id) ?? null;
  });

  const selectedEdge = $derived.by((): BoardEdge | null => {
    const currentSelection = selection;
    if (currentSelection?.kind !== 'edge' || board === null) {
      return null;
    }
    return board.edges.find((edge) => edge.id === currentSelection.id) ?? null;
  });

  const selectionKey = $derived(selection === null ? 'none' : `${selection.kind}:${selection.id}`);

  const displayBlocks = $derived.by((): BoardBlock[] => {
    const model = board;
    if (model === null) {
      return [];
    }
    return model.blocks.map((block) => {
      if (dragPreview !== null && dragPreview.id === block.id) {
        return { ...block, x: block.x + dragPreview.dx, y: block.y + dragPreview.dy };
      }
      if (resizePreview !== null && resizePreview.id === block.id) {
        return { ...block, w: resizePreview.w, h: resizePreview.h };
      }
      return block;
    });
  });

  const displayBlockById = $derived(new Map(displayBlocks.map((block) => [block.id, block])));

  const edgeGeometries = $derived.by(() => {
    const model = board;
    if (model === null) {
      return [];
    }
    return model.edges.flatMap((edge) => {
      const from = displayBlockById.get(edge.from);
      const to = displayBlockById.get(edge.to);
      if (from === undefined || to === undefined) {
        return [];
      }
      return [{ edge, geometry: computeEdgeGeometry(from, to) }];
    });
  });

  const saveLabel = $derived(
    session.saveStatus === 'saving'
      ? t.common.saveSaving
      : session.saveStatus === 'saved'
        ? t.common.saveSaved
        : session.saveStatus === 'error'
          ? t.common.saveNotSaved
          : t.common.saveIdle
  );

  const zoomLabel = $derived(
    formatNumber(view.zoom, locale, { style: 'percent', maximumFractionDigits: 0 })
  );

  $effect(() => {
    if (viewportEl !== null && worldEl !== null) {
      view.attach(viewportEl, worldEl);
    } else {
      view.detach();
    }
  });

  $effect(() => {
    const currentSelection = selection;
    if (currentSelection === null || board === null) {
      return;
    }
    const exists =
      currentSelection.kind === 'block'
        ? board.blocks.some((block) => block.id === currentSelection.id)
        : board.edges.some((edge) => edge.id === currentSelection.id);
    if (!exists) {
      selection = null;
    }
  });

  onMount(() => {
    const initial = board;
    if (viewportEl !== null && worldEl !== null) {
      view.attach(viewportEl, worldEl);
    }
    if (initial !== null) {
      void tick().then(() => view.showInitial(initial.width, initial.height, initial.blocks));
    }
    window.addEventListener('keydown', handleWindowKeydown);
    window.addEventListener('keyup', handleWindowKeyup);
    window.addEventListener('blur', handleWindowBlur);
  });

  onDestroy(() => {
    destroyed = true;
    clearNoticeTimer();
    cancelActiveGesture();
    window.removeEventListener('keydown', handleWindowKeydown);
    window.removeEventListener('keyup', handleWindowKeyup);
    window.removeEventListener('blur', handleWindowBlur);
    view.detach();
    void session.flushPendingSave();
  });

  function clearNoticeTimer(): void {
    if (noticeTimer !== null) {
      clearTimeout(noticeTimer);
      noticeTimer = null;
    }
  }

  function showNotice(text: string, tone: Notice['tone'] = 'error'): void {
    clearNoticeTimer();
    notice = { tone, text };
    if (tone === 'info') {
      noticeTimer = setTimeout(() => {
        notice = null;
        noticeTimer = null;
      }, 4500);
    }
  }

  function commit(mutate: (model: BoardFile) => BoardFile): boolean {
    const path = currentPath;
    if (path === null) {
      return false;
    }
    const raw = session.getSourceContent(path);
    if (raw === null) {
      showNotice(t.canvas.contentUnavailable);
      return false;
    }
    const next = applyBoardMutation(raw, mutate);
    if (next === null) {
      showNotice(t.canvas.updateUnsafe);
      return false;
    }
    if (!session.editBoard(path, next)) {
      showNotice(t.canvas.updateFailed);
      return false;
    }
    return true;
  }

  function isEditableTarget(target: EventTarget | null): boolean {
    return (
      target instanceof HTMLElement &&
      target.closest('input, textarea, select, [contenteditable="true"]') !== null
    );
  }

  function isInteractiveTarget(target: EventTarget | null): boolean {
    return (
      target instanceof Element &&
      target.closest(
        'button, a, input, textarea, select, [contenteditable="true"], [role="button"]'
      ) !== null
    );
  }

  function blurActiveControl(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) {
      active.blur();
    }
  }

  function startGesture(
    pointerId: number,
    captureEl: Element | null,
    handlers: GestureHandlers
  ): void {
    cancelActiveGesture();

    const handleMove = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) {
        return;
      }
      handlers.move(event);
    };
    const finish = (event: PointerEvent, cancelled: boolean) => {
      if (event.pointerId !== pointerId) {
        return;
      }
      cleanup();
      if (cancelled) {
        handlers.cancel();
      } else {
        handlers.end(event);
      }
    };
    const handleUp = (event: PointerEvent) => finish(event, false);
    const handleCancel = (event: PointerEvent) => finish(event, true);
    const handleBlur = () => {
      cancelActiveGesture();
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
      window.removeEventListener('blur', handleBlur);
      if (captureEl !== null) {
        try {
          if (captureEl.hasPointerCapture(pointerId)) {
            captureEl.releasePointerCapture(pointerId);
          }
        } catch {
          // Captura pode já ter sido libertada pelo browser.
        }
      }
      if (activeGesture?.pointerId === pointerId) {
        activeGesture = null;
      }
    };

    activeGesture = { pointerId, cleanup };
    window.addEventListener('pointermove', handleMove, { passive: false });
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
    window.addEventListener('blur', handleBlur);
    if (captureEl !== null) {
      try {
        captureEl.setPointerCapture(pointerId);
      } catch {
        // Captura indisponível: os listeners globais continuam a receber o gesto.
      }
    }
  }

  function cancelActiveGesture(): void {
    const current = activeGesture;
    if (current === null) {
      return;
    }
    current.cleanup();
    if (panning) {
      panning = false;
    }
    dragPreview = null;
    resizePreview = null;
    connectPreview = null;
  }

  function handleWindowBlur(): void {
    spaceHeld = false;
    cancelActiveGesture();
  }

  function handleWindowKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (editingId !== null || isEditableTarget(event.target)) {
        return;
      }
      if (activeGesture !== null) {
        cancelActiveGesture();
        return;
      }
      if (connectPreview !== null) {
        connectPreview = null;
        return;
      }
      if (selection !== null) {
        selection = null;
        event.preventDefault();
      }
      return;
    }

    if (event.key === ' ' && !isInteractiveTarget(event.target)) {
      spaceHeld = true;
      event.preventDefault();
      return;
    }

    if (isInteractiveTarget(event.target) || activeGesture !== null || editingId !== null) {
      return;
    }

    if ((event.key === 'Delete' || event.key === 'Backspace') && selection !== null) {
      event.preventDefault();
      deleteSelection();
      return;
    }

    if (event.key === 'Enter' && selection?.kind === 'block') {
      const block = selectedBlock;
      if (block?.type === 'text') {
        event.preventDefault();
        startEditing(block);
      }
    }
  }

  function handleWindowKeyup(event: KeyboardEvent): void {
    if (event.key === ' ') {
      spaceHeld = false;
    }
  }

  function beginPan(event: PointerEvent): void {
    const viewport = viewportEl;
    if (viewport === null) {
      return;
    }
    const startX = event.clientX;
    const startY = event.clientY;
    const startLeft = viewport.scrollLeft;
    const startTop = viewport.scrollTop;
    panning = true;
    startGesture(event.pointerId, viewport, {
      move: (moveEvent) => {
        view.panBy(moveEvent.clientX - startX, moveEvent.clientY - startY, startLeft, startTop);
      },
      end: () => {
        panning = false;
      },
      cancel: () => {
        panning = false;
      }
    });
  }

  function handleViewportPointerDownCapture(event: PointerEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    const middlePan = event.button === 1;
    const spacePan = event.button === 0 && spaceHeld;
    if (!middlePan && !spacePan) {
      return;
    }
    if (spacePan && target !== null && target.closest('button, a, input, textarea, select')) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    beginPan(event);
  }

  function handleViewportPointerDown(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('[data-canvas-block]') || target?.closest('[data-canvas-edge]')) {
      return;
    }
    event.preventDefault();
    blurActiveControl();
    if (editingId !== null) {
      commitTextEdit();
    }
    selection = null;
    beginPan(event);
  }

  function selectBlock(id: string): void {
    if (selection?.kind === 'block' && selection.id === id) {
      return;
    }
    selection = { kind: 'block', id };
  }

  function handleBlockPointerDown(event: PointerEvent, block: BoardBlock): void {
    if (event.button !== 0 || spaceHeld) {
      return;
    }
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (target?.closest('button, textarea, input, select')) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    const model = board;
    if (model === null) {
      return;
    }

    if (editingId !== null && editingId !== block.id) {
      commitTextEdit();
    }
    blurActiveControl();

    const now = performance.now();
    const isDoubleClick =
      block.type === 'text' &&
      lastBlockDown !== null &&
      lastBlockDown.id === block.id &&
      now - lastBlockDown.time < 350;
    lastBlockDown = { id: block.id, time: now };

    if (isDoubleClick) {
      lastBlockDown = null;
      startEditing(block);
      return;
    }

    if (editingId === block.id) {
      return;
    }

    selectBlock(block.id);
    const startWorld = view.toBoard(event.clientX, event.clientY);
    if (startWorld === null) {
      return;
    }
    const startClientX = event.clientX;
    const startClientY = event.clientY;
    let moved = false;

    startGesture(event.pointerId, event.currentTarget as Element | null, {
      move: (moveEvent) => {
        const point = view.toBoard(moveEvent.clientX, moveEvent.clientY);
        if (point === null) {
          return;
        }
        if (
          !moved &&
          Math.hypot(moveEvent.clientX - startClientX, moveEvent.clientY - startClientY) < 4
        ) {
          return;
        }
        moved = true;
        lastBlockDown = null;
        const rawDx = Math.round(point.x - startWorld.x);
        const rawDy = Math.round(point.y - startWorld.y);
        dragPreview = {
          id: block.id,
          dx: clampCanvasValue(rawDx, -block.x, model.width - block.x - block.w),
          dy: clampCanvasValue(rawDy, -block.y, model.height - block.y - block.h)
        };
      },
      end: () => {
        const preview = dragPreview;
        dragPreview = null;
        if (moved && preview !== null && preview.id === block.id) {
          commit((current) =>
            updateBlock(current, block.id, {
              x: block.x + preview.dx,
              y: block.y + preview.dy
            })
          );
        }
      },
      cancel: () => {
        dragPreview = null;
      }
    });
  }

  function startEditing(block: BoardBlock): void {
    if (block.type !== 'text') {
      return;
    }
    if (editingId !== null && editingId !== block.id) {
      commitTextEdit();
    }
    selection = { kind: 'block', id: block.id };
    editingId = block.id;
    editDraft = block.content ?? '';
  }

  function commitTextEdit(): void {
    const id = editingId;
    if (id === null) {
      return;
    }
    const draft = editDraft;
    editingId = null;
    editDraft = '';
    const current = board?.blocks.find((block) => block.id === id);
    if (current !== undefined && (current.content ?? '') !== draft) {
      commit((model) => updateBlock(model, id, { content: draft }));
    }
  }

  function cancelTextEdit(): void {
    editingId = null;
    editDraft = '';
  }

  function handleResizePointerDown(event: PointerEvent, block: BoardBlock): void {
    if (event.button !== 0) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    const model = board;
    if (model === null) {
      return;
    }
    if (editingId !== null) {
      commitTextEdit();
    }
    blurActiveControl();
    selection = { kind: 'block', id: block.id };
    const start = view.toBoard(event.clientX, event.clientY);
    if (start === null) {
      return;
    }
    const maxWidth = Math.max(1, model.width - block.x);
    const maxHeight = Math.max(1, model.height - block.y);
    const minWidth = Math.min(BOARD_BLOCK_MIN_WIDTH, maxWidth);
    const minHeight = Math.min(BOARD_BLOCK_MIN_HEIGHT, maxHeight);
    let resized = false;

    startGesture(event.pointerId, event.currentTarget as Element | null, {
      move: (moveEvent) => {
        const point = view.toBoard(moveEvent.clientX, moveEvent.clientY);
        if (point === null) {
          return;
        }
        const w = clampCanvasValue(
          Math.round(block.w + point.x - start.x),
          minWidth,
          maxWidth
        );
        const h = clampCanvasValue(
          Math.round(block.h + point.y - start.y),
          minHeight,
          maxHeight
        );
        resized = w !== block.w || h !== block.h;
        resizePreview = { id: block.id, w, h };
      },
      end: () => {
        const preview = resizePreview;
        resizePreview = null;
        if (resized && preview !== null && preview.id === block.id) {
          commit((current) =>
            updateBlock(current, block.id, { w: preview.w, h: preview.h })
          );
        }
      },
      cancel: () => {
        resizePreview = null;
      }
    });
  }

  function handleConnectPointerDown(event: PointerEvent, block: BoardBlock): void {
    if (event.button !== 0) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    const start = view.toBoard(event.clientX, event.clientY);
    if (start === null) {
      return;
    }
    blurActiveControl();
    selection = { kind: 'block', id: block.id };
    connectPreview = { path: computePreviewPath(block, start) };

    startGesture(event.pointerId, event.currentTarget as Element | null, {
      move: (moveEvent) => {
        const point = view.toBoard(moveEvent.clientX, moveEvent.clientY);
        if (point === null) {
          return;
        }
        connectPreview = { path: computePreviewPath(block, point) };
      },
      end: (endEvent) => {
        const preview = connectPreview;
        connectPreview = null;
        if (preview === null) {
          return;
        }
        const element = document.elementFromPoint(endEvent.clientX, endEvent.clientY);
        const targetBlock = element?.closest<HTMLElement>('[data-canvas-block]');
        const targetId = targetBlock?.dataset.blockId;
        if (targetId === undefined || targetId === block.id) {
          return;
        }
        let createdEdgeId: string | null = null;
        const ok = commit((current) => {
          const added = addEdge(current, block.id, targetId, '');
          if (added === null) {
            return current;
          }
          createdEdgeId = added.edgeId;
          return added.board;
        });
        if (ok && createdEdgeId !== null) {
          selection = { kind: 'edge', id: createdEdgeId };
        }
      },
      cancel: () => {
        connectPreview = null;
      }
    });
  }

  function nextPlacement(width: number, height: number): { x: number; y: number } {
    const model = board;
    if (model === null) {
      return { x: 0, y: 0 };
    }
    const center = view.visibleCenter() ?? { x: model.width / 2, y: model.height / 2 };
    const cascade = (model.blocks.length % 5) * 22;
    return {
      x: clampCanvasValue(
        Math.round(center.x - width / 2 + cascade),
        0,
        Math.max(0, model.width - width)
      ),
      y: clampCanvasValue(
        Math.round(center.y - height / 2 + cascade),
        0,
        Math.max(0, model.height - height)
      )
    };
  }

  function handleAddText(): void {
    const model = board;
    if (model === null) {
      return;
    }
    if (editingId !== null) {
      commitTextEdit();
    }
    const placement = nextPlacement(BOARD_BLOCK_DEFAULTS.text.w, BOARD_BLOCK_DEFAULTS.text.h);
    let createdId: string | null = null;
    const ok = commit((current) => {
      const added = addTextBlock(current, placement);
      createdId = added.blockId;
      return added.board;
    });
    if (ok && createdId !== null) {
      selection = { kind: 'block', id: createdId };
      editingId = createdId;
      editDraft = '';
    }
  }

  function handleAddNote(path: string): void {
    notePick = '';
    const model = board;
    if (path.length === 0 || model === null) {
      return;
    }
    if (editingId !== null) {
      commitTextEdit();
    }
    const placement = nextPlacement(
      BOARD_BLOCK_DEFAULTS['note-ref'].w,
      BOARD_BLOCK_DEFAULTS['note-ref'].h
    );
    let createdId: string | null = null;
    const ok = commit((current) => {
      const added = addNoteRefBlock(current, path, placement);
      createdId = added.blockId;
      return added.board;
    });
    if (ok && createdId !== null) {
      selection = { kind: 'block', id: createdId };
    }
  }

  function handleImageButton(): void {
    fileInputEl?.click();
  }

  async function imageDimensions(file: File): Promise<{ w: number; h: number }> {
    const fallback = { w: BOARD_BLOCK_DEFAULTS.image.w, h: BOARD_BLOCK_DEFAULTS.image.h };
    if (typeof createImageBitmap !== 'function') {
      return fallback;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const maxWidth = 360;
      const maxHeight = 260;
      const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
      const width = Math.max(
        BOARD_BLOCK_MIN_WIDTH,
        Math.round(bitmap.width * scale)
      );
      const height = Math.max(
        BOARD_BLOCK_MIN_HEIGHT,
        Math.round(bitmap.height * scale)
      );
      bitmap.close();
      return { w: width, h: height };
    } catch {
      return fallback;
    }
  }

  async function handleImageFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const model = board;
    const boardPath = currentPath;
    if (file === undefined || model === null || boardPath === null || imageBusy) {
      return;
    }
    if (editingId !== null) {
      commitTextEdit();
    }
    imageBusy = true;
    try {
      const size = await imageDimensions(file);
      if (destroyed || currentPath !== boardPath) {
        return;
      }
      const placement = nextPlacement(size.w, size.h);
      const result = await session.addBoardImage(file, { ...placement, ...size });
      if (!result.ok) {
        showNotice(result.message);
        return;
      }
      if (destroyed || currentPath !== boardPath) {
        return;
      }
      selection = { kind: 'block', id: result.blockId };
      showNotice(t.canvas.imageAdded, 'info');
    } finally {
      imageBusy = false;
    }
  }

  function resolveCanvasWikilink(target: string): CanvasWikilinkResolution {
    const resolution = linkResolver(target);
    if (resolution.status === 'resolved' && resolution.targetPath !== null) {
      const targetFile = session.snapshot.files.find(
        (file) => file.path === resolution.targetPath
      );
      if (targetFile?.kind === 'note') {
        return { status: 'resolved', path: resolution.targetPath };
      }
      return { status: 'missing' };
    }
    return resolution.status === 'ambiguous'
      ? { status: 'ambiguous' }
      : { status: 'missing' };
  }

  async function handleOpenWikilink(target: string): Promise<void> {
    if (editingId !== null) {
      commitTextEdit();
    }
    const resolution = resolveCanvasWikilink(target);
    if (resolution.status === 'resolved') {
      const opened = await session.selectFile(resolution.path);
      if (!opened) {
        showNotice(session.saveError ?? t.canvas.openWikilinkError);
      }
      return;
    }
    showNotice(
      resolution.status === 'ambiguous'
        ? t.canvas.ambiguousWikilink(target)
        : t.canvas.missingWikilink(target)
    );
  }

  async function handleOpenNote(path: string): Promise<void> {
    if (path.length === 0) {
      return;
    }
    if (editingId !== null) {
      commitTextEdit();
    }
    const exists = session.snapshot.files.some((file) => file.path === path);
    if (!exists) {
      showNotice(t.canvas.linkedNoteMissing(path));
      return;
    }
    const opened = await session.selectFile(path);
    if (!opened) {
      showNotice(session.saveError ?? t.canvas.openLinkedError);
    }
  }

  function handleUpdateBlock(patch: BoardBlockPatch): void {
    if (selection?.kind !== 'block') {
      return;
    }
    const id = selection.id;
    commit((current) => updateBlock(current, id, patch));
  }

  function handleUpdateEdge(label: string): void {
    if (selection?.kind !== 'edge') {
      return;
    }
    const id = selection.id;
    commit((current) => updateEdge(current, id, { label }));
  }

  function deleteSelection(): void {
    const currentSelection = selection;
    if (currentSelection === null) {
      return;
    }
    if (currentSelection.kind === 'block') {
      if (editingId === currentSelection.id) {
        cancelTextEdit();
      }
      const id = currentSelection.id;
      if (commit((current) => removeBlock(current, id))) {
        selection = null;
      }
      return;
    }
    const id = currentSelection.id;
    if (commit((current) => removeEdge(current, id))) {
      selection = null;
    }
  }

  function selectEdge(event: PointerEvent, edge: BoardEdge): void {
    event.stopPropagation();
    if (editingId !== null) {
      commitTextEdit();
    }
    selection = { kind: 'edge', id: edge.id };
  }

  function handleEdgeKeydown(event: KeyboardEvent, edge: BoardEdge): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (editingId !== null) {
        commitTextEdit();
      }
      selection = { kind: 'edge', id: edge.id };
    }
  }

  function wheelZoom(node: HTMLElement): { destroy: () => void } {
    const handleWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) {
        return;
      }
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * 0.0015);
      void view.zoomBy(factor, event.clientX, event.clientY);
    };
    node.addEventListener('wheel', handleWheel, { passive: false });
    return {
      destroy: () => node.removeEventListener('wheel', handleWheel)
    };
  }

  function readAttachment(path: string): Promise<Blob> {
    return session.readAttachment(path);
  }

  function blockRect(block: BoardBlock): CanvasRect {
    return { x: block.x, y: block.y, w: block.w, h: block.h };
  }
</script>

{#if board === null}
  <section class="canvas-invalid" aria-labelledby="canvas-invalid-title">
    <div class="canvas-invalid__card">
      <span class="canvas-invalid__icon"><Icon name="warning" size={24} /></span>
      <p class="canvas-invalid__eyebrow">{t.canvas.label}</p>
      <h1 id="canvas-invalid-title" class="canvas-invalid__title">
        {selectedFile?.title ?? t.canvas.unavailable}
      </h1>
      <p class="canvas-invalid__text">
        {selectedFile?.issue?.message ??
          (rawContent === null
            ? t.canvas.contentUnavailableSession
            : t.canvas.invalidFile)}
      </p>
      {#if selectedFile?.path}
        <code class="canvas-invalid__path">{selectedFile.path}</code>
      {/if}
      <button type="button" class="canvas-invalid__button" onclick={() => void session.refresh()}>
        {t.common.tryAgain}
      </button>
    </div>
  </section>
{:else}
  <div class="canvas" class:canvas--space={spaceHeld}>
    <header class="canvas__header">
      {@render headerAction?.()}
      <span class="canvas__icon" aria-hidden="true"><Icon name="board" size={17} /></span>
      <div class="canvas__meta">
        <strong class="canvas__title">{board.title}</strong>
        <span class="canvas__path">{selectedFile?.path ?? ''}</span>
      </div>
      <span class="save-state save-state--{session.saveStatus}" role="status" aria-live="polite">
        <span class="save-state__dot" aria-hidden="true"></span>
        {saveLabel}
      </span>
    </header>

    {#if session.saveError}
      <div class="canvas__error" role="alert">
        <span>{session.saveError}</span>
        <button type="button" onclick={() => void session.flushPendingSave()}>
          {t.common.tryAgain}
        </button>
      </div>
    {/if}

    {#if notice}
      <div
        class="canvas__notice canvas__notice--{notice.tone}"
        role={notice.tone === 'error' ? 'alert' : 'status'}
      >
        <span>{notice.text}</span>
        <button
          type="button"
          aria-label={t.common.closeNotice}
          title={t.common.closeNotice}
          onclick={() => {
            clearNoticeTimer();
            notice = null;
          }}
        >
          <Icon name="x" size={13} />
        </button>
      </div>
    {/if}

    <div class="canvas__toolbar">
      <div class="canvas__tool-group">
        <button type="button" class="canvas__tool" onclick={handleAddText}>
          <Icon name="plus" size={14} />
          {t.canvas.text}
        </button>
        <label class="canvas__select-label">
          <Icon name="note" size={14} />
          <select
            class="canvas__select"
            aria-label={t.canvas.addLinkedNoteAria}
            value={notePick}
            onchange={(event) => handleAddNote(event.currentTarget.value)}
            disabled={noteOptions.length === 0}
          >
            <option value="">{t.canvas.linkedNotePlaceholder}</option>
            {#each noteOptions as note (note.path)}
              <option value={note.path}>{note.title}</option>
            {/each}
          </select>
        </label>
        <button
          type="button"
          class="canvas__tool"
          disabled={imageBusy}
          onclick={handleImageButton}
        >
          <Icon name="image" size={14} />
          {imageBusy ? t.canvas.sending : t.canvas.image}
        </button>
        <input
          bind:this={fileInputEl}
          class="sr-only"
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          aria-label={t.canvas.chooseImageAria}
          onchange={(event) => void handleImageFile(event)}
        />
      </div>

      <div class="canvas__tool-group canvas__tool-group--zoom">
        <button
          type="button"
          class="canvas__zoom-button"
          aria-label={t.canvas.zoomOut}
          title={t.canvas.zoomOut}
          onclick={() => void view.zoomBy(1 / 1.2)}
        >
          −
        </button>
        <button
          type="button"
          class="canvas__zoom-readout"
          title={t.canvas.zoomResetTitle}
          onclick={() => void view.setZoom(1)}
        >
          {zoomLabel}
        </button>
        <button
          type="button"
          class="canvas__zoom-button"
          aria-label={t.canvas.zoomIn}
          title={t.canvas.zoomIn}
          onclick={() => void view.zoomBy(1.2)}
        >
          +
        </button>
        <button
          type="button"
          class="canvas__tool canvas__tool--fit"
          title={t.canvas.fitTitle}
          onclick={() => void view.fit(board.width, board.height)}
        >
          {t.canvas.fit}
        </button>
      </div>
    </div>

    <div class="canvas__workspace">
      <div
        class="canvas__viewport"
        class:canvas__viewport--panning={panning}
        role="application"
        aria-label={t.canvas.interactiveAreaAria}
        bind:this={viewportEl}
        use:wheelZoom
        onpointerdowncapture={handleViewportPointerDownCapture}
        onpointerdown={handleViewportPointerDown}
      >
        <div
          class="canvas__sizer"
          style:width={`${board.width * view.zoom + CANVAS_VIEW_PADDING * 2}px`}
          style:height={`${board.height * view.zoom + CANVAS_VIEW_PADDING * 2}px`}
        >
          <div
            class="canvas__world"
            bind:this={worldEl}
            style:width={`${board.width}px`}
            style:height={`${board.height}px`}
            style:transform={`translate3d(${CANVAS_VIEW_PADDING}px, ${CANVAS_VIEW_PADDING}px, 0) scale(${view.zoom})`}
          >
            <svg
              class="canvas__edges"
              width={board.width}
              height={board.height}
              viewBox={`0 0 ${board.width} ${board.height}`}
              aria-label={t.canvas.edgesAria}
            >
              <defs>
                <marker
                  id="canvas-arrow"
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--canvas-edge)" />
                </marker>
                <marker
                  id="canvas-arrow-selected"
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--accent)" />
                </marker>
              </defs>

              {#each edgeGeometries as entry (entry.edge.id)}
                {@const selected = selection?.kind === 'edge' && selection.id === entry.edge.id}
                <g class="canvas-edge" class:canvas-edge--selected={selected}>
                  {#if entry.edge.label.length > 0}
                    <text
                      class="canvas-edge__label"
                      x={entry.geometry.labelX}
                      y={entry.geometry.labelY - 8}
                      text-anchor="middle"
                    >
                      {entry.edge.label}
                    </text>
                  {/if}
                  <path
                    class="canvas-edge__line"
                    d={entry.geometry.path}
                    marker-end={selected
                      ? 'url(#canvas-arrow-selected)'
                      : 'url(#canvas-arrow)'}
                  />
                  <path
                    class="canvas-edge__hit"
                    d={entry.geometry.path}
                    data-canvas-edge
                    role="button"
                    tabindex="0"
                    aria-label={t.canvas.edgeAria(entry.edge.from, entry.edge.to)}
                    onpointerdown={(event) => selectEdge(event, entry.edge)}
                    onkeydown={(event) => handleEdgeKeydown(event, entry.edge)}
                  />
                </g>
              {/each}

              {#if connectPreview !== null}
                <path class="canvas-edge__preview" d={connectPreview.path} />
              {/if}
            </svg>

            {#each displayBlocks as block (block.id)}
              <CanvasBlock
                {block}
                rect={blockRect(block)}
                selected={selection?.kind === 'block' && selection.id === block.id}
                editing={editingId === block.id}
                draft={editingId === block.id ? editDraft : ''}
                noteTitle={block.ref ? (noteTitleByPath.get(block.ref) ?? null) : null}
                completionFiles={session.snapshot.files}
                completionTags={completionTags}
                completionCurrentPath={currentPath}
                autocompleteScale={view.zoom}
                {readAttachment}
                onPointerDown={handleBlockPointerDown}
                onDraftInput={(value) => (editDraft = value)}
                onCommitEdit={commitTextEdit}
                onCancelEdit={cancelTextEdit}
                onResizePointerDown={handleResizePointerDown}
                onConnectPointerDown={handleConnectPointerDown}
                onOpenNote={(path) => void handleOpenNote(path)}
                resolveWikilink={resolveCanvasWikilink}
                onOpenWikilink={(target) => void handleOpenWikilink(target)}
              />
            {/each}
          </div>
        </div>
      </div>

      {#key selectionKey}
        <CanvasProperties
          block={selectedBlock}
          edge={selectedEdge}
          notes={noteOptions}
          onUpdateBlock={handleUpdateBlock}
          onUpdateEdge={handleUpdateEdge}
          onDelete={deleteSelection}
          onEditText={() => {
            if (selectedBlock !== null) {
              startEditing(selectedBlock);
            }
          }}
          onOpenNote={(path) => void handleOpenNote(path)}
        />
      {/key}
    </div>

    <footer class="canvas__footer">
      <span>{t.canvas.footerMoveHint}</span>
      <span class="canvas__footer-hint">{t.canvas.footerZoomHint}</span>
    </footer>
  </div>
{/if}

<style>
  .canvas {
    --canvas-edge: color-mix(in srgb, var(--text-secondary) 72%, transparent);
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--bg-app);
  }

  .canvas--space .canvas__viewport {
    cursor: grab;
  }

  .canvas__header {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px clamp(16px, 3vw, 28px);
    border-bottom: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
  }

  .canvas__icon {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-accent-soft);
    color: var(--success);
  }

  .canvas__meta {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .canvas__title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-primary);
    font-size: 0.82rem;
    font-weight: 640;
  }

  .canvas__path {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.68rem;
  }

  .save-state {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 9px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-muted);
    font-size: 0.69rem;
    font-weight: 560;
    white-space: nowrap;
  }

  .save-state__dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--text-muted);
  }

  .save-state--saving {
    color: var(--warning);
  }

  .save-state--saving .save-state__dot {
    background: var(--warning);
  }

  .save-state--saved {
    color: var(--success);
  }

  .save-state--saved .save-state__dot {
    background: var(--success);
  }

  .save-state--error {
    color: var(--danger);
  }

  .save-state--error .save-state__dot {
    background: var(--danger);
  }

  .canvas__error,
  .canvas__notice {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px clamp(16px, 3vw, 28px);
    border-bottom: 1px solid;
    font-size: 0.76rem;
    line-height: 1.45;
  }

  .canvas__error {
    border-color: var(--danger);
    background: color-mix(in srgb, var(--danger) 10%, var(--bg-app));
    color: var(--danger);
  }

  .canvas__notice--info {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--text-secondary);
  }

  .canvas__notice--error {
    border-color: var(--warning);
    background: color-mix(in srgb, var(--warning) 9%, var(--bg-app));
    color: var(--warning);
  }

  .canvas__error button,
  .canvas__notice button {
    flex: 0 0 auto;
    display: inline-grid;
    place-items: center;
    min-width: 24px;
    height: 24px;
    padding: 4px 8px;
    border-radius: var(--radius-xs);
    border: 1px solid currentColor;
    background: transparent;
    color: inherit;
    font-size: 0.72rem;
    font-weight: 600;
  }

  .canvas__toolbar {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding: 9px clamp(16px, 3vw, 28px);
    border-bottom: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
  }

  .canvas__tool-group {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .canvas__tool,
  .canvas__zoom-button,
  .canvas__zoom-readout {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 30px;
    padding: 0 10px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 0.72rem;
    font-weight: 600;
    white-space: nowrap;
  }

  .canvas__tool:hover:not(:disabled),
  .canvas__zoom-button:hover,
  .canvas__zoom-readout:hover {
    border-color: var(--border-accent);
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .canvas__tool:disabled {
    opacity: 0.5;
  }

  .canvas__select-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 8px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    color: var(--text-secondary);
  }

  .canvas__select {
    max-width: 170px;
    height: 100%;
    border: 0;
    background: transparent;
    color: var(--text-primary);
    font-size: 0.72rem;
    font-weight: 560;
    outline: none;
  }

  .canvas__select:disabled {
    opacity: 0.55;
  }

  .canvas__zoom-button {
    width: 30px;
    padding: 0;
    font-size: 0.95rem;
  }

  .canvas__zoom-readout {
    min-width: 52px;
    padding: 0 6px;
    font-variant-numeric: tabular-nums;
  }

  .canvas__tool--fit {
    margin-left: 2px;
  }

  .canvas__workspace {
    flex: 1 1 auto;
    display: flex;
    min-height: 0;
    min-width: 0;
  }

  .canvas__viewport {
    position: relative;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    overflow: auto;
    background: var(--bg-app);
    cursor: default;
    touch-action: none;
  }

  .canvas__viewport--panning {
    cursor: grabbing;
  }

  .canvas__sizer {
    position: relative;
    min-width: 100%;
    min-height: 100%;
  }

  .canvas__world {
    position: absolute;
    top: 0;
    left: 0;
    transform-origin: 0 0;
    border-radius: var(--radius-sm);
    background-color: var(--bg-sidebar);
    background-image:
      linear-gradient(to right, var(--border-subtle) 1px, transparent 1px),
      linear-gradient(to bottom, var(--border-subtle) 1px, transparent 1px);
    background-size: 32px 32px;
    outline: 1px solid var(--border-strong);
    box-shadow: var(--shadow-sm);
    will-change: transform;
  }

  .canvas__edges {
    position: absolute;
    inset: 0;
    overflow: visible;
    pointer-events: none;
  }

  .canvas-edge__line {
    fill: none;
    stroke: var(--canvas-edge);
    stroke-width: 2;
    pointer-events: none;
  }

  .canvas-edge--selected .canvas-edge__line {
    stroke: var(--accent);
    stroke-width: 2.5;
  }

  .canvas-edge__hit {
    fill: none;
    stroke: transparent;
    stroke-width: 16;
    pointer-events: stroke;
    cursor: pointer;
  }

  .canvas-edge__hit:focus {
    outline: none;
  }

  .canvas-edge__label {
    fill: var(--text-secondary);
    stroke: var(--bg-sidebar);
    stroke-width: 4px;
    paint-order: stroke;
    stroke-linejoin: round;
    font-family: var(--font-sans);
    font-size: 11px;
    font-weight: 600;
    pointer-events: none;
    user-select: none;
  }

  .canvas-edge--selected .canvas-edge__label {
    fill: var(--accent);
  }

  .canvas-edge__preview {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2;
    stroke-dasharray: 6 5;
    pointer-events: none;
  }

  .canvas__footer {
    flex: 0 0 auto;
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 8px clamp(16px, 3vw, 28px);
    border-top: 1px solid var(--border-subtle);
    color: var(--text-muted);
    font-size: 0.68rem;
  }

  .canvas__footer-hint {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .canvas-invalid {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    padding: clamp(28px, 6vw, 72px) clamp(20px, 5vw, 64px);
  }

  .canvas-invalid__card {
    display: flex;
    flex-direction: column;
    align-items: center;
    max-width: 520px;
    text-align: center;
  }

  .canvas-invalid__icon {
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    margin-bottom: 16px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--border-strong);
    background: color-mix(in srgb, var(--warning) 10%, transparent);
    color: var(--warning);
  }

  .canvas-invalid__eyebrow {
    margin-bottom: 8px;
    color: var(--warning);
    font-size: 0.68rem;
    font-weight: 650;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .canvas-invalid__title {
    font-size: clamp(1.3rem, 2.4vw, 1.7rem);
    font-weight: 680;
    line-height: 1.2;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
  }

  .canvas-invalid__text {
    margin-top: 10px;
    color: var(--text-secondary);
    font-size: 0.86rem;
    line-height: 1.6;
    text-wrap: pretty;
  }

  .canvas-invalid__path {
    margin-top: 8px;
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.72rem;
    overflow-wrap: anywhere;
  }

  .canvas-invalid__button {
    margin-top: 18px;
    height: 36px;
    padding: 0 14px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.82rem;
    font-weight: 600;
  }

  .canvas-invalid__button:hover {
    background: var(--bg-hover);
  }

  @media (max-width: 720px) {
    .canvas__footer-hint {
      display: none;
    }
  }
</style>
