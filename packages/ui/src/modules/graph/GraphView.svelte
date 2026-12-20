<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { GraphNodeKind, ProjectGraph } from '@nebula/core-indexer';
  import Icon from '#lib/components/Icon.svelte';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import GraphCanvas from './GraphCanvas.svelte';
  import GraphControls from './GraphControls.svelte';
  import GraphNodeCard from './GraphNodeCard.svelte';
  import {
    collectGraphTags,
    createGraphIndex,
    filterGraph,
    graphHasActiveFilters,
    visibleNeighbors
  } from './graphModel';
  import { getGraphScene } from './graphScene.svelte';

  interface Props {
    slug: string;
    graph: ProjectGraph;
    selectedPath: string | null;
    onOpenFile: (path: string) => Promise<boolean>;
    onClose: () => void;
  }

  let { slug, graph, selectedPath, onOpenFile, onClose }: Props = $props();
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);

  interface CanvasApi {
    zoomBy: (factor: number) => void;
    fitToGraph: () => void;
  }

  const scene = untrack(() => getGraphScene(slug));
  let canvas = $state<CanvasApi | null>(null);
  let reducedMotion = $state(false);
  let openingId = $state<string | null>(null);
  let notice = $state<string | null>(null);

  const graphIndex = $derived(createGraphIndex(graph));
  const tags = $derived(collectGraphTags(graph, locale));
  const visible = $derived(filterGraph(graph, graphIndex, scene.filters));
  const hasActiveFilters = $derived(graphHasActiveFilters(scene.filters));
  const selectedNode = $derived(
    scene.selectedId === null ? null : (graphIndex.nodesById.get(scene.selectedId) ?? null)
  );
  const initialPositions = untrack(() => new Map(scene.positions));
  const initialCamera = untrack(() => (scene.camera === null ? null : { ...scene.camera }));
  const allNodeIds = $derived(new Set(graph.nodes.map((node) => node.id)));
  const visibleSelectedNeighbors = $derived(
    selectedNode === null ? [] : visibleNeighbors(graphIndex, visible.nodeIds, selectedNode.id)
  );

  const focusedByFile = $derived(
    selectedPath !== null && graphIndex.nodesById.has(selectedPath) ? selectedPath : null
  );

  $effect(() => {
    scene.prune(graph);
  });

  $effect(() => {
    if (scene.selectedId !== null && !visible.nodeIds.has(scene.selectedId)) {
      scene.selectedId = null;
    }
  });

  onMount(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = (): void => {
      reducedMotion = mediaQuery.matches;
    };
    sync();
    mediaQuery.addEventListener('change', sync);
    return () => mediaQuery.removeEventListener('change', sync);
  });

  function toggleKind(kind: GraphNodeKind): void {
    scene.filters.kinds[kind] = !scene.filters.kinds[kind];
  }

  function setTag(tag: string | null): void {
    scene.filters.tag = tag;
  }

  function toggleOrphans(): void {
    scene.filters.hideOrphans = !scene.filters.hideOrphans;
  }

  function clearFilters(): void {
    scene.resetFilters();
  }

  function selectNode(id: string | null): void {
    scene.selectedId = id !== null && scene.selectedId === id ? null : id;
    notice = null;
  }

  function rememberPositions(positions: Map<string, { x: number; y: number }>): void {
    scene.positions = positions;
  }

  function rememberCamera(camera: { centerX: number; centerY: number; zoom: number }): void {
    scene.camera = camera;
  }

  async function openNode(id: string): Promise<void> {
    if (openingId !== null) {
      return;
    }
    openingId = id;
    notice = null;
    try {
      const opened = await onOpenFile(id);
      if (!opened) {
        notice = t.starMap.openError;
      }
    } catch {
      notice = t.starMap.openError;
    } finally {
      openingId = null;
    }
  }

  function focusFromSelectedPath(): void {
    if (focusedByFile !== null && visible.nodeIds.has(focusedByFile)) {
      selectNode(focusedByFile);
    }
  }

  const orphanCount = $derived(graphIndex.orphans.size);
</script>

<section class="graph-view" aria-label={t.starMap.ariaLabel}>
  <div class="graph-view__canvas">
    <GraphCanvas
      bind:this={canvas}
      {visible}
      {graphIndex}
      {allNodeIds}
      selectedId={scene.selectedId}
      {initialPositions}
      {initialCamera}
      {reducedMotion}
      onSelect={selectNode}
      onOpen={(id) => void openNode(id)}
      onCameraChange={rememberCamera}
      onPositionsChange={rememberPositions}
    />
  </div>

  <div class="graph-view__toolbar">
    <GraphControls
      filters={scene.filters}
      {tags}
      totalCount={graph.nodes.length}
      visibleCount={visible.nodes.length}
      {orphanCount}
      onToggleKind={toggleKind}
      onTagChange={setTag}
      onToggleOrphans={toggleOrphans}
      onClearFilters={clearFilters}
      onClose={onClose}
    />
  </div>

  {#if notice !== null}
    <div class="graph-view__notice" role="alert">
      <Icon name="warning" size={14} />
      <span>{notice}</span>
    </div>
  {/if}

  {#if graph.nodes.length === 0}
    <div class="graph-view__empty">
      <span class="graph-view__empty-icon"><Icon name="graph" size={24} /></span>
      <p class="graph-view__empty-title">{t.starMap.emptyTitle}</p>
      <p class="graph-view__empty-text">{t.starMap.buildHint}</p>
    </div>
  {:else if visible.nodes.length === 0}
    <div class="graph-view__empty">
      <span class="graph-view__empty-icon"><Icon name="graph" size={24} /></span>
      <p class="graph-view__empty-title">{t.starMap.filteredEmptyTitle}</p>
      <p class="graph-view__empty-text">{t.starMap.filteredEmptyHint}</p>
      {#if hasActiveFilters}
        <button type="button" class="graph-view__empty-action" onclick={clearFilters}>
          {t.starMap.clearFilters}
        </button>
      {/if}
    </div>
  {/if}

  {#if selectedNode !== null}
    <div class="graph-view__card">
      <GraphNodeCard
        node={selectedNode}
        visibleNeighborCount={visibleSelectedNeighbors.length}
        onOpen={() => void openNode(selectedNode.id)}
        onClear={() => selectNode(null)}
      />
    </div>
  {/if}

  {#if focusedByFile !== null && scene.selectedId === null}
    <button
      type="button"
      class="graph-view__file-hint"
      onclick={focusFromSelectedPath}
      title={t.starMap.focusFileTitle}
    >
      <Icon name="note" size={14} />
      {t.starMap.focusFile}
    </button>
  {/if}

  <div class="graph-view__zoom" role="group" aria-label={t.starMap.zoomControlsAria}>
    <button type="button" aria-label={t.starMap.zoomIn} title={t.starMap.zoomIn} onclick={() => canvas?.zoomBy(1.25)}>
      +
    </button>
    <button type="button" aria-label={t.starMap.zoomOut} title={t.starMap.zoomOut} onclick={() => canvas?.zoomBy(1 / 1.25)}>
      −
    </button>
    <button
      type="button"
      class="graph-view__zoom-fit"
      aria-label={t.starMap.fitAllAria}
      title={t.starMap.fitAllTitle}
      onclick={() => canvas?.fitToGraph()}
    >
      {t.starMap.fit}
    </button>
  </div>
</section>

<style>
  .graph-view {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    background:
      radial-gradient(circle at 50% 45%, var(--bg-accent-soft), transparent 56%),
      transparent;
  }

  .graph-view__canvas {
    position: absolute;
    inset: 0;
  }

  .graph-view__toolbar {
    position: absolute;
    top: 12px;
    left: 12px;
    right: 12px;
    z-index: 3;
    display: flex;
    justify-content: center;
    pointer-events: none;
  }

  .graph-view__toolbar :global(.graph-controls) {
    max-width: 100%;
    pointer-events: auto;
  }

  .graph-view__notice {
    position: absolute;
    top: 74px;
    left: 50%;
    z-index: 4;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: min(460px, calc(100% - 32px));
    padding: 8px 11px;
    transform: translateX(-50%);
    border: 1px solid color-mix(in srgb, var(--danger) 46%, var(--border-subtle));
    border-radius: var(--radius-sm);
    background: var(--bg-elevated);
    color: var(--danger);
    box-shadow: var(--shadow-md);
    font-size: 0.76rem;
  }

  .graph-view__empty {
    position: absolute;
    top: 50%;
    left: 50%;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: min(380px, calc(100% - 36px));
    padding: 24px;
    transform: translate(-50%, -50%);
    border: 1px dashed var(--border-strong);
    border-radius: var(--radius-lg);
    background: color-mix(in srgb, var(--bg-elevated) 88%, transparent);
    text-align: center;
    pointer-events: auto;
  }

  .graph-view__empty-icon {
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    margin-bottom: 12px;
    border: 1px solid var(--border-accent);
    border-radius: var(--radius-md);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  .graph-view__empty-title {
    margin: 0;
    color: var(--text-primary);
    font-size: 0.95rem;
    font-weight: 650;
  }

  .graph-view__empty-text {
    margin: 6px 0 0;
    color: var(--text-muted);
    font-size: 0.78rem;
    line-height: 1.5;
  }

  .graph-view__empty-action {
    margin-top: 14px;
    height: 32px;
    padding: 0 12px;
    border: 1px solid var(--border-accent);
    border-radius: var(--radius-sm);
    background: var(--bg-accent-soft);
    color: var(--accent);
    font: inherit;
    font-size: 0.76rem;
    font-weight: 600;
    cursor: pointer;
  }

  .graph-view__card {
    position: absolute;
    left: 14px;
    bottom: 14px;
    z-index: 3;
  }

  .graph-view__file-hint {
    position: absolute;
    left: 14px;
    bottom: 14px;
    z-index: 3;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 32px;
    padding: 0 11px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--bg-elevated) 93%, transparent);
    box-shadow: var(--shadow-sm);
    color: var(--text-secondary);
    font: inherit;
    font-size: 0.75rem;
    cursor: pointer;
  }

  .graph-view__file-hint:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .graph-view__zoom {
    position: absolute;
    right: 14px;
    bottom: 14px;
    z-index: 3;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 3px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--bg-elevated) 93%, transparent);
    box-shadow: var(--shadow-sm);
  }

  .graph-view__zoom button {
    display: grid;
    place-items: center;
    min-width: 30px;
    height: 30px;
    padding: 0 7px;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-secondary);
    font: inherit;
    font-size: 1rem;
    line-height: 1;
    cursor: pointer;
  }

  .graph-view__zoom button:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .graph-view__zoom .graph-view__zoom-fit {
    padding: 0 9px;
    font-size: 0.72rem;
  }

  .graph-view__empty-action:focus-visible,
  .graph-view__file-hint:focus-visible,
  .graph-view__zoom button:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  @media (max-width: 620px) {
    .graph-view__toolbar {
      top: 8px;
      left: 8px;
      right: 8px;
      justify-content: flex-start;
      overflow-x: auto;
      pointer-events: auto;
    }

    .graph-view__card,
    .graph-view__file-hint {
      left: 8px;
      bottom: 8px;
    }

    .graph-view__zoom {
      right: 8px;
      bottom: 8px;
    }
  }
</style>
