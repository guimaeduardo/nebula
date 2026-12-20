<script lang="ts">
  import type { GraphNode } from '@nebula/core-indexer';
  import Icon from '#lib/components/Icon.svelte';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';

  interface Props {
    node: GraphNode;
    visibleNeighborCount: number;
    onOpen: () => void;
    onClear: () => void;
  }

  let { node, visibleNeighborCount, onOpen, onClear }: Props = $props();
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);
</script>

<aside class="node-card" aria-label={t.starMap.nodeCardAria}>
  <div class="node-card__header">
    <span class="node-card__kind node-card__kind--{node.kind}">
      <span class="node-card__kind-mark" aria-hidden="true"></span>
      {t.starMap.kinds[node.kind]}
    </span>
    <button
      type="button"
      class="node-card__close"
      aria-label={t.starMap.clearFocus}
      title={t.starMap.clearFocus}
      onclick={onClear}
    >
      <Icon name="x" size={13} />
    </button>
  </div>

  <h2 class="node-card__title">{node.title}</h2>
  <p class="node-card__meta">
    {t.starMap.neighbors(visibleNeighborCount, formatNumber(visibleNeighborCount, locale))}
    {#if node.degree !== visibleNeighborCount}
      <span>· {t.starMap.degreeInFullMapCount(formatNumber(node.degree, locale))}</span>
    {/if}
  </p>

  {#if node.tags.length > 0}
    <div class="node-card__tags" aria-label={t.starMap.nodeTagsAria}>
      {#each node.tags as tag (tag)}
        <span class="node-card__tag">#{tag}</span>
      {/each}
    </div>
  {/if}

  <button type="button" class="node-card__open" onclick={onOpen}>
    <Icon name="link" size={14} />
    {t.starMap.openFile}
  </button>
</aside>

<style>
  .node-card {
    width: min(284px, calc(100vw - 32px));
    padding: 13px 14px 14px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--bg-elevated) 94%, transparent);
    box-shadow: var(--shadow-md);
    backdrop-filter: blur(8px);
    color: var(--text-primary);
  }

  .node-card__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .node-card__kind {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--text-secondary);
    font-size: 0.67rem;
    font-weight: 650;
    letter-spacing: 0.09em;
    text-transform: uppercase;
  }

  .node-card__kind-mark {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
  }

  .node-card__kind--kanban .node-card__kind-mark {
    border-radius: 2px;
    background: var(--warning);
  }

  .node-card__kind--board .node-card__kind-mark {
    border-radius: 1px;
    background: var(--success);
    transform: rotate(45deg);
  }

  .node-card__close {
    display: grid;
    place-items: center;
    width: 25px;
    height: 25px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }

  .node-card__close:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .node-card__title {
    margin: 8px 0 0;
    font-size: 0.95rem;
    font-weight: 650;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .node-card__meta {
    margin: 5px 0 0;
    color: var(--text-muted);
    font-size: 0.73rem;
    line-height: 1.4;
  }

  .node-card__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: 9px;
  }

  .node-card__tag {
    padding: 3px 7px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-pill);
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 0.68rem;
  }

  .node-card__open {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    width: 100%;
    min-height: 34px;
    margin-top: 12px;
    border: 1px solid var(--border-accent);
    border-radius: var(--radius-sm);
    background: var(--bg-accent-soft);
    color: var(--accent);
    font: inherit;
    font-size: 0.77rem;
    font-weight: 620;
    cursor: pointer;
  }

  .node-card__open:hover {
    background: var(--bg-hover);
  }

  .node-card__close:focus-visible,
  .node-card__open:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }
</style>
