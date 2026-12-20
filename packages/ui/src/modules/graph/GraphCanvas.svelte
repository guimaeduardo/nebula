<script lang="ts">
  import { onMount } from 'svelte';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import {
    clampZoom,
    drawGraph,
    fitCamera,
    hitTestNode,
    readGraphPalette,
    screenToWorld,
    zoomCameraAt,
    type GraphCamera,
    type GraphPalette
  } from './graphRenderer';
  import { focusNeighborhood, type GraphIndex, type VisibleGraph } from './graphModel';
  import {
    GraphSimulation,
    type SimulationPoint
  } from './graphSimulation';

  interface Props {
    visible: VisibleGraph;
    graphIndex: GraphIndex;
    allNodeIds: ReadonlySet<string>;
    selectedId: string | null;
    initialPositions: ReadonlyMap<string, SimulationPoint>;
    initialCamera: GraphCamera | null;
    reducedMotion: boolean;
    onSelect: (id: string | null) => void;
    onOpen: (id: string) => void;
    onCameraChange: (camera: GraphCamera) => void;
    onPositionsChange: (positions: Map<string, SimulationPoint>) => void;
  }

  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);

  let {
    visible,
    graphIndex,
    allNodeIds,
    selectedId,
    initialPositions,
    initialCamera,
    reducedMotion,
    onSelect,
    onOpen,
    onCameraChange,
    onPositionsChange
  }: Props = $props();

  interface PointerPoint {
    x: number;
    y: number;
  }

  interface NodeDragCandidate {
    id: string;
    pointerId: number;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    moved: boolean;
  }

  interface PanStart {
    pointerId: number;
    startX: number;
    startY: number;
    camera: GraphCamera;
    moved: boolean;
  }

  interface PinchStart {
    distance: number;
    worldX: number;
    worldY: number;
    camera: GraphCamera;
  }

  const FIXED_STEP_MS = 1000 / 60;

  let containerEl: HTMLDivElement;
  let canvasEl: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D | null = null;
  let simulation: GraphSimulation | null = null;
  let palette: GraphPalette | null = null;
  let camera: GraphCamera = { centerX: 0, centerY: 0, zoom: 1 };
  let cameraReady = false;
  let width = 0;
  let height = 0;
  let dpr = 1;

  let hoveredId: string | null = null;
  let draggingId: string | null = null;
  let mode: 'idle' | 'pan' | 'node' | 'pinch' = 'idle';
  let nodeDrag: NodeDragCandidate | null = null;
  let panStart: PanStart | null = null;
  let pinchStart: PinchStart | null = null;
  const pointers = new Map<number, PointerPoint>();

  let frameHandle = 0;
  let lastFrameTime = 0;
  let accumulator = 0;
  let dirty = true;
  let mql: MediaQueryList | null = null;
  let cursor = $state<'default' | 'grab' | 'grabbing' | 'pointer'>('grab');

  const ariaLabel = $derived.by(() => {
    const selected =
      selectedId === null
        ? null
        : (visible.nodes.find((node) => node.id === selectedId)?.title ?? null);
    const base = t.starMap.describeCounts(
      formatNumber(visible.nodes.length, locale),
      formatNumber(visible.edges.length, locale)
    );
    return selected === null ? base : `${base} ${t.starMap.focusHint(selected)}`;
  });

  function localPoint(event: PointerEvent | WheelEvent | MouseEvent): PointerPoint {
    const rect = canvasEl.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function effectiveFocusId(): string | null {
    if (hoveredId !== null && visible.nodeIds.has(hoveredId)) {
      return hoveredId;
    }
    if (selectedId !== null && visible.nodeIds.has(selectedId)) {
      return selectedId;
    }
    return null;
  }

  function invalidate(): void {
    dirty = true;
    scheduleFrame();
  }

  function scheduleFrame(): void {
    if (frameHandle === 0 && typeof requestAnimationFrame === 'function') {
      frameHandle = requestAnimationFrame(frame);
    }
  }

  function drawNow(): void {
    if (ctx === null || palette === null || simulation === null || width <= 0 || height <= 0) {
      return;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const focusIds = focusNeighborhood(graphIndex, visible.nodeIds, effectiveFocusId());
    drawGraph(ctx, {
      nodes: visible.nodes,
      edges: visible.edges,
      simulationNodes: simulation.positions(),
      camera,
      width,
      height,
      palette,
      focusIds,
      selectedId,
      hoveredId,
      draggingId,
      reducedMotion
    });
  }

  function frame(now: number): void {
    frameHandle = 0;
    if (simulation !== null && simulation.isHot()) {
      if (reducedMotion) {
        simulation.settle();
        accumulator = 0;
        lastFrameTime = 0;
        dirty = true;
      } else {
        const elapsed = lastFrameTime === 0 ? FIXED_STEP_MS : Math.min(50, now - lastFrameTime);
        lastFrameTime = now;
        accumulator += elapsed;
        let steps = 0;
        while (accumulator >= FIXED_STEP_MS && steps < 3) {
          simulation.step();
          accumulator -= FIXED_STEP_MS;
          steps += 1;
        }
        if (steps > 0) {
          dirty = true;
        }
        if (!simulation.isHot()) {
          accumulator = 0;
        }
      }
    } else {
      lastFrameTime = 0;
      accumulator = 0;
    }

    if (dirty) {
      dirty = false;
      drawNow();
    }

    if (simulation !== null && simulation.isHot()) {
      scheduleFrame();
    } else {
      lastFrameTime = 0;
    }
  }

  function setCamera(next: GraphCamera, persist = true): void {
    camera = next;
    if (persist) {
      onCameraChange(camera);
    }
    invalidate();
  }

  function applyCanvasSize(): void {
    if (containerEl === undefined) {
      return;
    }
    const rect = containerEl.getBoundingClientRect();
    const nextWidth = Math.max(1, Math.round(rect.width));
    const nextHeight = Math.max(1, Math.round(rect.height));
    dpr = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
    width = nextWidth;
    height = nextHeight;
    canvasEl.width = Math.round(width * dpr);
    canvasEl.height = Math.round(height * dpr);
    if (
      !cameraReady &&
      simulation !== null &&
      rect.width > 24 &&
      rect.height > 24
    ) {
      camera = initialCamera ?? fitCamera(simulation.positions(), width, height);
      cameraReady = true;
      onCameraChange(camera);
    }
    invalidate();
  }

  export function zoomBy(factor: number): void {
    if (width <= 0 || height <= 0) {
      return;
    }
    setCamera(zoomCameraAt(camera, width / 2, height / 2, factor, width, height));
  }

  export function fitToGraph(): void {
    if (simulation === null || width <= 0 || height <= 0) {
      return;
    }
    setCamera(fitCamera(simulation.positions(), width, height));
  }

  function savePositions(): void {
    if (simulation !== null) {
      onPositionsChange(simulation.exportPositions());
    }
  }

  function updateCursor(): void {
    if (mode === 'pan' || mode === 'node' || mode === 'pinch') {
      cursor = 'grabbing';
    } else if (hoveredId !== null) {
      cursor = 'pointer';
    } else {
      cursor = 'grab';
    }
  }

  function pinNode(id: string, screenX: number, screenY: number, drag: NodeDragCandidate): void {
    if (simulation === null) {
      return;
    }
    const world = screenToWorld(screenX, screenY, camera, width, height);
    simulation.pin(id, { x: world.x + drag.offsetX, y: world.y + drag.offsetY });
    draggingId = id;
    invalidate();
  }

  function beginPinch(): void {
    const points = [...pointers.values()];
    const first = points[0];
    const second = points[1];
    if (first === undefined || second === undefined) {
      return;
    }
    if (mode === 'node' && simulation !== null && nodeDrag !== null) {
      simulation.pin(nodeDrag.id, null);
    }
    nodeDrag = null;
    draggingId = null;
    panStart = null;
    mode = 'pinch';
    const midX = (first.x + second.x) / 2;
    const midY = (first.y + second.y) / 2;
    const world = screenToWorld(midX, midY, camera, width, height);
    pinchStart = {
      distance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
      worldX: world.x,
      worldY: world.y,
      camera
    };
    updateCursor();
  }

  function handlePointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    if (simulation === null || width <= 0) {
      return;
    }
    const point = localPoint(event);
    pointers.set(event.pointerId, point);
    try {
      canvasEl.setPointerCapture(event.pointerId);
    } catch {
      // Alguns dispositivos não suportam captura; os eventos continuam no canvas.
    }

    if (pointers.size === 2) {
      beginPinch();
      return;
    }
    if (pointers.size > 2) {
      return;
    }

    const hit = hitTestNode(simulation.positions(), camera, width, height, point.x, point.y);
    if (hit !== null) {
      const world = screenToWorld(point.x, point.y, camera, width, height);
      const node = simulation.getNode(hit.id);
      mode = 'node';
      nodeDrag = {
        id: hit.id,
        pointerId: event.pointerId,
        startX: point.x,
        startY: point.y,
        offsetX: (node?.x ?? world.x) - world.x,
        offsetY: (node?.y ?? world.y) - world.y,
        moved: false
      };
      panStart = null;
      hoveredId = hit.id;
    } else {
      mode = 'pan';
      panStart = {
        pointerId: event.pointerId,
        startX: point.x,
        startY: point.y,
        camera,
        moved: false
      };
      nodeDrag = null;
      hoveredId = null;
    }
    updateCursor();
    invalidate();
  }

  function handlePointerMove(event: PointerEvent): void {
    if (!pointers.has(event.pointerId) || simulation === null) {
      if (event.pointerType === 'mouse') {
        const point = localPoint(event);
        const hit = hitTestNode(simulation?.positions() ?? [], camera, width, height, point.x, point.y);
        const nextHover = hit?.id ?? null;
        if (nextHover !== hoveredId) {
          hoveredId = nextHover;
          updateCursor();
          invalidate();
        }
      }
      return;
    }
    const point = localPoint(event);
    pointers.set(event.pointerId, point);

    if (mode === 'pinch' && pointers.size >= 2 && pinchStart !== null) {
      const points = [...pointers.values()];
      const first = points[0];
      const second = points[1];
      if (first === undefined || second === undefined) {
        return;
      }
      const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y));
      const midX = (first.x + second.x) / 2;
      const midY = (first.y + second.y) / 2;
      const zoom = clampZoom(pinchStart.camera.zoom * (distance / pinchStart.distance));
      setCamera({
        centerX: pinchStart.worldX - (midX - width / 2) / zoom,
        centerY: pinchStart.worldY - (midY - height / 2) / zoom,
        zoom
      });
      return;
    }

    if (mode === 'pan' && panStart !== null && panStart.pointerId === event.pointerId) {
      const dx = point.x - panStart.startX;
      const dy = point.y - panStart.startY;
      if (Math.hypot(dx, dy) > 3) {
        panStart.moved = true;
      }
      setCamera({
        centerX: panStart.camera.centerX - dx / panStart.camera.zoom,
        centerY: panStart.camera.centerY - dy / panStart.camera.zoom,
        zoom: panStart.camera.zoom
      });
      return;
    }

    if (mode === 'node' && nodeDrag !== null && nodeDrag.pointerId === event.pointerId) {
      const dx = point.x - nodeDrag.startX;
      const dy = point.y - nodeDrag.startY;
      if (!nodeDrag.moved && Math.hypot(dx, dy) > 3) {
        nodeDrag.moved = true;
      }
      if (nodeDrag.moved) {
        pinNode(nodeDrag.id, point.x, point.y, nodeDrag);
      }
      return;
    }

    if (event.pointerType === 'mouse') {
      const hit = hitTestNode(simulation.positions(), camera, width, height, point.x, point.y);
      const nextHover = hit?.id ?? null;
      if (nextHover !== hoveredId) {
        hoveredId = nextHover;
        updateCursor();
        invalidate();
      }
    }
  }

  function finishInteraction(event: PointerEvent, allowSelection: boolean): void {
    if (!pointers.has(event.pointerId)) {
      return;
    }
    const point = localPoint(event);
    pointers.delete(event.pointerId);
    try {
      if (canvasEl.hasPointerCapture(event.pointerId)) {
        canvasEl.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignora falhas de captura já libertada.
    }

    if (mode === 'node' && nodeDrag !== null && nodeDrag.pointerId === event.pointerId) {
      const drag = nodeDrag;
      const wasMoved = drag.moved;
      nodeDrag = null;
      if (wasMoved) {
        simulation?.pin(drag.id, null);
        draggingId = null;
        savePositions();
      } else if (allowSelection) {
        onSelect(drag.id);
      }
      hoveredId = drag.id;
    } else if (mode === 'pan' && panStart !== null && panStart.pointerId === event.pointerId) {
      const wasMoved = panStart.moved;
      panStart = null;
      if (!wasMoved && allowSelection) {
        onSelect(null);
      }
      if (simulation !== null) {
        const hit = hitTestNode(simulation.positions(), camera, width, height, point.x, point.y);
        hoveredId = event.pointerType === 'mouse' ? (hit?.id ?? null) : null;
      }
    }

    if (pointers.size < 2) {
      pinchStart = null;
    }
    if (pointers.size === 0) {
      mode = 'idle';
      nodeDrag = null;
      panStart = null;
      pinchStart = null;
    } else if (mode === 'pinch' || mode === 'node' || mode === 'pan') {
      mode = 'idle';
    }
    updateCursor();
    invalidate();
  }

  function handlePointerUp(event: PointerEvent): void {
    finishInteraction(event, true);
  }

  function handlePointerCancel(event: PointerEvent): void {
    if (nodeDrag !== null && nodeDrag.pointerId === event.pointerId) {
      simulation?.pin(nodeDrag.id, null);
      draggingId = null;
      nodeDrag = null;
    }
    finishInteraction(event, false);
  }

  function handlePointerLeave(): void {
    if (mode === 'idle' && hoveredId !== null) {
      hoveredId = null;
      updateCursor();
      invalidate();
    }
  }

  function handleDoubleClick(event: MouseEvent): void {
    if (simulation === null) {
      return;
    }
    const point = localPoint(event);
    const hit = hitTestNode(simulation.positions(), camera, width, height, point.x, point.y);
    if (hit !== null) {
      onOpen(hit.id);
    }
  }

  function handleWheel(event: WheelEvent): void {
    if (simulation === null || width <= 0) {
      return;
    }
    event.preventDefault();
    const point = localPoint(event);
    const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    const factor = Math.exp(-Math.max(-240, Math.min(240, delta)) * 0.0015);
    setCamera(zoomCameraAt(camera, point.x, point.y, factor, width, height));
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && selectedId !== null && visible.nodeIds.has(selectedId)) {
      event.preventDefault();
      onOpen(selectedId);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onSelect(null);
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      zoomBy(1.2);
    } else if (event.key === '-') {
      event.preventDefault();
      zoomBy(1 / 1.2);
    } else if (event.key === '0') {
      event.preventDefault();
      fitToGraph();
    }
  }

  $effect(() => {
    const currentVisible = visible;
    const currentSelected = selectedId;
    const currentIndex = graphIndex;
    const fullIds = allNodeIds;
    void currentSelected;
    void currentIndex;
    void currentVisible.nodes;
    void currentVisible.edges;
    if (simulation === null) {
      return;
    }
    const changed = simulation.sync(currentVisible.nodes, currentVisible.edges);
    simulation.retainPositions(fullIds);
    if (hoveredId !== null && !currentVisible.nodeIds.has(hoveredId)) {
      hoveredId = null;
      updateCursor();
    }
    if (changed) {
      if (reducedMotion) {
        simulation.settle();
      } else {
        scheduleFrame();
      }
    }
    invalidate();
  });

  onMount(() => {
    ctx = canvasEl.getContext('2d');
    palette = readGraphPalette(containerEl);
    mql = window.matchMedia('(prefers-reduced-motion: reduce)');

    simulation = new GraphSimulation(initialPositions);
    const hasCachedPositions =
      visible.nodes.length > 0 &&
      visible.nodes.every((node) => initialPositions.has(node.id));
    simulation.sync(visible.nodes, visible.edges, { initial: !hasCachedPositions });
    simulation.retainPositions(allNodeIds);
    if (hasCachedPositions) {
      simulation.freeze();
    } else if (reducedMotion || mql.matches) {
      simulation.settle();
    } else {
      simulation.warmup(36);
    }

    applyCanvasSize();

    const resizeObserver = new ResizeObserver(() => {
      applyCanvasSize();
    });
    resizeObserver.observe(containerEl);

    const themeObserver = new MutationObserver(() => {
      if (palette !== null) {
        palette = readGraphPalette(containerEl);
        invalidate();
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    });

    const handleReducedMotion = (event: MediaQueryListEvent): void => {
      if (event.matches && simulation !== null) {
        simulation.settle();
        invalidate();
      }
    };
    mql.addEventListener('change', handleReducedMotion);

    canvasEl.addEventListener('wheel', handleWheel, { passive: false });

    invalidate();

    return () => {
      if (frameHandle !== 0) {
        cancelAnimationFrame(frameHandle);
        frameHandle = 0;
      }
      resizeObserver.disconnect();
      themeObserver.disconnect();
      mql?.removeEventListener('change', handleReducedMotion);
      canvasEl.removeEventListener('wheel', handleWheel);
      savePositions();
    };
  });
</script>

<div class="graph-canvas" bind:this={containerEl}>
  <canvas
    bind:this={canvasEl}
    class="graph-canvas__surface"
    style:cursor
    tabindex="0"
    aria-label={ariaLabel}
    onpointerdown={handlePointerDown}
    onpointermove={handlePointerMove}
    onpointerup={handlePointerUp}
    onpointercancel={handlePointerCancel}
    onpointerleave={handlePointerLeave}
    ondblclick={handleDoubleClick}
    onkeydown={handleKeydown}
  ></canvas>
</div>

<style>
  .graph-canvas {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .graph-canvas__surface {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    outline: none;
  }

  .graph-canvas__surface:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -3px;
  }
</style>
