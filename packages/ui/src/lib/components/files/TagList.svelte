<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  const workspace = getWorkspaceController();
  const session = workspace.session;
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);
</script>

<div class="tag-list">
  {#if session.snapshot.tags.length === 0}
    <p class="tag-list__empty">
      {t.tagList.emptyBefore} <code>#ideia</code> {t.tagList.emptyAfter}
    </p>
  {:else}
    <div class="tag-list__items" role="group" aria-label={t.tagList.groupAria}>
      {#each session.snapshot.tags as tag (tag.tag)}
        <button
          type="button"
          class="tag"
          class:tag--active={session.tagFilter === tag.tag}
          aria-pressed={session.tagFilter === tag.tag}
          title={t.tagList.filterTitle(tag.tag)}
          onclick={() => session.toggleTag(tag.tag)}
        >
          <span class="tag__hash" aria-hidden="true"><Icon name="hash" size={12} /></span>
          <span class="tag__name">{tag.tag}</span>
          <span class="tag__count">{formatNumber(tag.count, locale)}</span>
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .tag-list {
    min-width: 0;
  }

  .tag-list__empty {
    color: var(--text-muted);
    font-size: 0.73rem;
    line-height: 1.55;
  }

  .tag-list__empty code {
    font-family: var(--font-mono);
    font-size: 0.92em;
  }

  .tag-list__items {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    height: 27px;
    padding: 0 8px 0 6px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 0.73rem;
    transition:
      border-color var(--transition-fast),
      background var(--transition-fast);
  }

  .tag:hover {
    border-color: var(--border-strong);
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .tag--active {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  .tag__hash {
    display: inline-flex;
    color: var(--accent);
  }

  .tag__name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 560;
  }

  .tag__count {
    color: var(--text-muted);
    font-size: 0.66rem;
    font-variant-numeric: tabular-nums;
  }
</style>
