<script lang="ts">
  import type { GraphNodeKind } from '@nebula/core-indexer';
  import Icon from '#lib/components/Icon.svelte';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import {
    GRAPH_NODE_KINDS,
    graphHasActiveFilters,
    type GraphFilters
  } from './graphModel';

  interface Props {
    filters: GraphFilters;
    tags: readonly string[];
    totalCount: number;
    visibleCount: number;
    orphanCount: number;
    onToggleKind: (kind: GraphNodeKind) => void;
    onTagChange: (tag: string | null) => void;
    onToggleOrphans: () => void;
    onClearFilters: () => void;
    onClose: () => void;
  }

  let {
    filters,
    tags,
    totalCount,
    visibleCount,
    orphanCount,
    onToggleKind,
    onTagChange,
    onToggleOrphans,
    onClearFilters,
    onClose
  }: Props = $props();

  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);
  const hasActiveFilters = $derived(graphHasActiveFilters(filters));

  function handleTagChange(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value;
    onTagChange(value.length === 0 ? null : value);
  }
</script>

<div class="graph-controls" role="toolbar" aria-label={t.starMap.filtersLabel}>
  <div class="graph-controls__group" role="group" aria-label={t.starMap.filterKindsAria}>
    {#each GRAPH_NODE_KINDS as kind (kind)}
      <button
        type="button"
        class="filter-chip filter-chip--{kind}"
        class:filter-chip--off={!filters.kinds[kind]}
        aria-pressed={filters.kinds[kind]}
        onclick={() => onToggleKind(kind)}
      >
        <span class="filter-chip__mark" aria-hidden="true"></span>
        {t.starMap.kindFilters[kind]}
      </button>
    {/each}
  </div>

  <span class="graph-controls__divider" aria-hidden="true"></span>

  <label class="graph-controls__field">
    <span class="graph-controls__label">{t.starMap.tag}</span>
    <select class="graph-controls__select" value={filters.tag ?? ''} onchange={handleTagChange}>
      <option value="">{t.starMap.allTags}</option>
      {#each tags as tag (tag)}
        <option value={tag}>#{tag}</option>
      {/each}
    </select>
  </label>

  <label class="graph-controls__check">
    <input
      type="checkbox"
      checked={filters.hideOrphans}
      onchange={onToggleOrphans}
    />
    <span>{t.starMap.hideIsolatedCount(formatNumber(orphanCount, locale))}</span>
  </label>

  {#if hasActiveFilters}
    <button type="button" class="graph-controls__clear" onclick={onClearFilters}>
      {t.starMap.clearFilters}
    </button>
  {/if}

  <span class="graph-controls__count" aria-live="polite">
    {t.starMap.countVisible(formatNumber(visibleCount, locale), formatNumber(totalCount, locale))}
  </span>

  <button
    type="button"
    class="graph-controls__close"
    aria-label={t.topBar.backToFile}
    title={t.topBar.backToFile}
    onclick={onClose}
  >
    <Icon name="x" size={15} />
  </button>
</div>

<style>
  .graph-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 10px;
    padding: 9px 12px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--bg-elevated) 93%, transparent);
    box-shadow: var(--shadow-sm);
    backdrop-filter: blur(8px);
    color: var(--text-secondary);
    font-size: 0.76rem;
  }

  .graph-controls__group {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .graph-controls__divider {
    width: 1px;
    height: 20px;
    background: var(--border-subtle);
  }

  .filter-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 29px;
    padding: 0 9px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-pill);
    background: var(--bg-input);
    color: var(--text-secondary);
    font: inherit;
    font-weight: 580;
    cursor: pointer;
    transition:
      border-color var(--transition-fast),
      background var(--transition-fast),
      opacity var(--transition-fast);
  }

  .filter-chip:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .filter-chip--off {
    opacity: 0.5;
  }

  .filter-chip__mark {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
  }

  .filter-chip--kanban .filter-chip__mark {
    border-radius: 2px;
    background: var(--warning);
  }

  .filter-chip--board .filter-chip__mark {
    border-radius: 1px;
    background: var(--success);
    transform: rotate(45deg);
  }

  .graph-controls__field {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .graph-controls__label {
    color: var(--text-muted);
  }

  .graph-controls__select {
    height: 29px;
    max-width: 150px;
    padding: 0 8px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    color: var(--text-primary);
    font: inherit;
  }

  .graph-controls__check {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    user-select: none;
  }

  .graph-controls__check input {
    accent-color: var(--accent);
  }

  .graph-controls__clear,
  .graph-controls__close {
    height: 29px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-secondary);
    font: inherit;
    cursor: pointer;
  }

  .graph-controls__clear {
    padding: 0 9px;
  }

  .graph-controls__clear:hover,
  .graph-controls__close:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .graph-controls__count {
    margin-left: auto;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .graph-controls__close {
    display: grid;
    place-items: center;
    width: 29px;
    padding: 0;
  }

  .filter-chip:focus-visible,
  .graph-controls__select:focus-visible,
  .graph-controls__clear:focus-visible,
  .graph-controls__close:focus-visible,
  .graph-controls__check input:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  @media (max-width: 720px) {
    .graph-controls__divider {
      display: none;
    }

    .graph-controls__count {
      margin-left: 0;
    }
  }
</style>
