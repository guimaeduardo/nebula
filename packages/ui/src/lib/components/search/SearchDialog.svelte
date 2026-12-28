<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { WorkspaceSearchIndex, WorkspaceSearchResult } from '#lib/search/workspaceSearch.ts';
  import Icon from '#lib/components/Icon.svelte';
  import Modal from '#lib/components/common/Modal.svelte';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  interface Props {
    onClose: () => void;
  }

  let { onClose }: Props = $props();

  const workspace = getWorkspaceController();
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);

  let query = $state('');
  let index = $state<WorkspaceSearchIndex | null>(null);
  let loading = $state(true);
  let loadError = $state(false);
  let openError = $state(false);
  let opening = $state(false);
  let selectedIndex = $state(0);
  let inputEl = $state<HTMLInputElement | null>(null);
  let listEl = $state<HTMLDivElement | null>(null);
  let alive = true;

  const results = $derived<WorkspaceSearchResult[]>(
    index === null ? [] : index.search(query, 40)
  );
  const activeIndex = $derived(
    results.length === 0 ? -1 : Math.min(selectedIndex, results.length - 1)
  );
  const hasQuery = $derived(query.trim().length > 0);

  $effect(() => {
    void query;
    selectedIndex = 0;
  });

  $effect(() => {
    const current = activeIndex;
    const list = listEl;
    if (current < 0 || list === null) {
      return;
    }
    const element = list.querySelector<HTMLElement>(`[data-result-index="${current}"]`);
    element?.scrollIntoView({ block: 'nearest' });
  });

  onMount(() => {
    void (async () => {
      try {
        const built = await workspace.buildSearchIndex();
        if (!alive) {
          return;
        }
        index = built;
      } catch {
        if (alive) {
          loadError = true;
        }
      } finally {
        if (alive) {
          loading = false;
          void tick().then(() => inputEl?.focus());
        }
      }
    })();

    return () => {
      alive = false;
    };
  });

  function moveSelection(direction: 1 | -1): void {
    if (results.length === 0) {
      return;
    }
    selectedIndex = (activeIndex + direction + results.length) % results.length;
  }

  async function choose(result: WorkspaceSearchResult): Promise<void> {
    if (opening) {
      return;
    }
    opening = true;
    openError = false;
    const opened = await workspace.openSearchResult(result);
    opening = false;
    if (!alive) {
      return;
    }
    if (opened) {
      onClose();
    } else {
      openError = true;
    }
  }

  function handleInputKeydown(event: KeyboardEvent): void {
    if (event.isComposing) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveSelection(1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveSelection(-1);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const active = activeIndex >= 0 ? results[activeIndex] : undefined;
      if (active !== undefined) {
        void choose(active);
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  }
</script>

<Modal title={t.search.title} {onClose}>
  <div class="search">
    <div class="search__field">
      <span class="search__field-icon" aria-hidden="true"><Icon name="search" size={17} /></span>
      <input
        bind:this={inputEl}
        class="search__input"
        type="search"
        autocomplete="off"
        spellcheck="false"
        placeholder={t.search.placeholder}
        aria-label={t.search.inputAria}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={results.length > 0}
        aria-controls="workspace-search-results"
        aria-activedescendant={activeIndex >= 0 ? `workspace-search-result-${activeIndex}` : undefined}
        bind:value={query}
        onkeydown={handleInputKeydown}
      />
      <kbd class="search__kbd">Esc</kbd>
    </div>

    {#if loading}
      <div class="search__state" role="status">
        <span class="search__state-icon search__state-icon--spin" aria-hidden="true">
          <Icon name="refresh" size={19} />
        </span>
        <p>{t.search.loading}</p>
      </div>
    {:else if loadError}
      <div class="search__state search__state--error" role="alert">
        <span class="search__state-icon" aria-hidden="true"><Icon name="warning" size={19} /></span>
        <p>{t.search.loadError}</p>
      </div>
    {:else if !hasQuery}
      <div class="search__state">
        <span class="search__state-icon" aria-hidden="true"><Icon name="search" size={19} /></span>
        <p>{t.search.hint}</p>
      </div>
    {:else if results.length === 0}
      <div class="search__state" role="status">
        <span class="search__state-icon" aria-hidden="true"><Icon name="search" size={19} /></span>
        <p class="search__state-title">{t.search.emptyTitle(query.trim())}</p>
        <p>{t.search.emptyText}</p>
      </div>
    {:else}
      <div class="search__summary" role="status">
        {t.search.count(results.length, formatNumber(results.length, locale))}
      </div>
      <div
        bind:this={listEl}
        id="workspace-search-results"
        class="search__results"
        role="listbox"
        aria-label={t.search.resultsAria}
      >
        {#each results as result, i (result.id)}
          <button
            type="button"
            id={`workspace-search-result-${i}`}
            class="result"
            class:result--active={i === activeIndex}
            data-result-index={i}
            role="option"
            aria-selected={i === activeIndex}
            disabled={opening}
            onmouseenter={() => (selectedIndex = i)}
            onclick={() => void choose(result)}
          >
            <span class="result__icon" aria-hidden="true">
              <Icon name={result.kind === 'card' ? 'kanban' : 'note'} size={15} />
            </span>
            <span class="result__body">
              <span class="result__heading">
                <strong class="result__title">{result.title}</strong>
                <span class="result__kind">
                  {result.kind === 'card' ? t.search.kindCard : t.search.kindNote}
                </span>
              </span>
              <span class="result__context">{result.projectName} · {result.context}</span>
              {#if result.snippet.length > 0}
                <span class="result__snippet">{result.snippet}</span>
              {/if}
              {#if result.tags.length > 0}
                <span class="result__tags" aria-label={t.search.tagsAria}>
                  {#each result.tags.slice(0, 5) as tag (tag)}
                    <span class="result__tag">#{tag}</span>
                  {/each}
                </span>
              {/if}
            </span>
          </button>
        {/each}
      </div>
    {/if}

    {#if openError}
      <p class="search__error" role="alert">{t.search.openError}</p>
    {/if}

    <p class="search__footer">{t.search.footer}</p>
  </div>
</Modal>

<style>
  .search {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
  }

  .search__field {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
  }

  .search__field:focus-within {
    border-color: var(--border-accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent);
  }

  .search__field-icon {
    flex: 0 0 auto;
    display: inline-flex;
    color: var(--text-muted);
  }

  .search__input {
    flex: 1 1 auto;
    min-width: 0;
    height: 40px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--text-primary);
    font: inherit;
    font-size: 0.92rem;
    outline: none;
  }

  .search__input::placeholder {
    color: var(--text-muted);
  }

  .search__input::-webkit-search-cancel-button {
    appearance: none;
  }

  .search__kbd {
    flex: 0 0 auto;
    padding: 4px 6px;
    border-radius: 5px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-sidebar);
    color: var(--text-muted);
    font-family: var(--font-sans);
    font-size: 0.65rem;
    line-height: 1;
  }

  .search__state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 30px 18px;
    color: var(--text-muted);
    text-align: center;
    font-size: 0.78rem;
    line-height: 1.5;
  }

  .search__state p {
    margin: 0;
  }

  .search__state-title {
    color: var(--text-primary);
    font-weight: 620;
  }

  .search__state--error {
    color: var(--danger);
  }

  .search__state-icon {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    margin-bottom: 2px;
    border-radius: 50%;
    background: var(--bg-hover);
    color: var(--text-muted);
  }

  .search__state--error .search__state-icon {
    background: color-mix(in srgb, var(--danger) 12%, transparent);
    color: var(--danger);
  }

  .search__state-icon--spin {
    animation: search-spin 1s linear infinite;
  }

  .search__summary {
    color: var(--text-muted);
    font-size: 0.68rem;
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  .search__results {
    display: flex;
    flex-direction: column;
    gap: 3px;
    max-height: min(360px, 46vh);
    margin: 0 -6px;
    padding: 0 6px;
    overflow-y: auto;
  }

  .result {
    display: flex;
    align-items: flex-start;
    gap: 9px;
    width: 100%;
    padding: 8px 9px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-primary);
    text-align: left;
    cursor: pointer;
  }

  .result:hover,
  .result--active {
    border-color: var(--border-subtle);
    background: var(--bg-hover);
  }

  .result--active {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
  }

  .result:disabled {
    cursor: wait;
    opacity: 0.72;
  }

  .result__icon {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    margin-top: 1px;
    border-radius: var(--radius-xs);
    background: var(--bg-input);
    color: var(--accent);
  }

  .result__body {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .result__heading {
    display: flex;
    align-items: baseline;
    gap: 7px;
    min-width: 0;
  }

  .result__title {
    min-width: 0;
    overflow: hidden;
    font-size: 0.82rem;
    font-weight: 620;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .result__kind {
    flex: 0 0 auto;
    padding: 1px 6px;
    border-radius: var(--radius-pill);
    background: var(--bg-input);
    color: var(--text-muted);
    font-size: 0.6rem;
    font-weight: 650;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .result__context {
    overflow: hidden;
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.66rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .result__snippet {
    color: var(--text-secondary);
    font-size: 0.72rem;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }

  .result__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .result__tag {
    padding: 1px 5px;
    border-radius: var(--radius-xs);
    background: var(--pomodoro-soft);
    color: var(--pomodoro);
    font-size: 0.62rem;
    font-weight: 580;
  }

  .search__error {
    margin: 0;
    padding: 8px 10px;
    border-radius: var(--radius-xs);
    border: 1px solid color-mix(in srgb, var(--danger) 50%, transparent);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
    color: var(--danger);
    font-size: 0.72rem;
  }

  .search__footer {
    margin: 0;
    padding-top: 10px;
    border-top: 1px solid var(--border-subtle);
    color: var(--text-muted);
    font-size: 0.66rem;
    text-align: center;
  }

  @keyframes search-spin {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .search__state-icon--spin {
      animation: none;
    }
  }
</style>
