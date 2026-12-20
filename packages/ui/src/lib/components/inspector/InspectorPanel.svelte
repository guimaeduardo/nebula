<script lang="ts">
  import type { IndexedBacklink, IndexedFileKind } from '@nebula/core-indexer';
  import Icon from '#lib/components/Icon.svelte';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  interface BacklinkGroup {
    sourcePath: string;
    sourceTitle: string;
    items: IndexedBacklink[];
  }

  const KIND_ICON: Record<IndexedFileKind, 'note' | 'kanban' | 'board'> = {
    note: 'note',
    kanban: 'kanban',
    board: 'board'
  };

  const workspace = getWorkspaceController();
  const session = workspace.session;
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);

  const selected = $derived(session.selectedFile);

  const backlinkGroups = $derived.by((): BacklinkGroup[] => {
    if (!selected) {
      return [];
    }
    const groups = new Map<string, BacklinkGroup>();
    for (const backlink of selected.backlinks) {
      let group = groups.get(backlink.sourcePath);
      if (!group) {
        group = {
          sourcePath: backlink.sourcePath,
          sourceTitle: backlink.sourceTitle,
          items: []
        };
        groups.set(backlink.sourcePath, group);
      }
      group.items.push(backlink);
    }
    return [...groups.values()];
  });

  async function openFile(path: string | null): Promise<void> {
    if (path !== null) {
      await session.selectFile(path);
    }
  }

  function linkStatusLabel(status: 'resolved' | 'unresolved' | 'ambiguous', candidates: number): string {
    if (status === 'unresolved') {
      return t.inspector.notFound;
    }
    if (status === 'ambiguous') {
      return t.inspector.ambiguous(formatNumber(candidates, locale));
    }
    return '';
  }
</script>

{#if selected}
  <div class="details">
    <section class="summary" aria-label={t.inspector.summaryAria}>
      <span class="summary__icon summary__icon--{selected.kind}" aria-hidden="true">
        <Icon name={KIND_ICON[selected.kind]} size={18} />
      </span>
      <div class="summary__text">
        <span class="summary__kind">{t.inspector.kinds[selected.kind]}</span>
        <strong>{selected.title}</strong>
        <code>{selected.path}</code>
      </div>
    </section>

    {#if selected.issue}
      <div class="issue" role="alert">
        <Icon name="warning" size={15} />
        <span>{selected.issue.message}</span>
      </div>
    {/if}

    <section class="block" aria-labelledby="outgoing-title">
      <header class="block__header">
        <h3 id="outgoing-title" class="block__title">
          <Icon name="link" size={14} /> {t.inspector.outgoing}
        </h3>
        <span class="block__count">{formatNumber(selected.outgoing.length, locale)}</span>
      </header>

      {#if selected.outgoing.length === 0}
        <p class="block__empty">{t.inspector.outgoingEmpty}</p>
      {:else}
        <ul class="link-list">
          {#each selected.outgoing as link, index (`${link.start}-${link.end}-${index}`)}
            <li>
              <button
                type="button"
                class="link-item"
                class:link-item--inactive={link.status !== 'resolved'}
                disabled={link.status !== 'resolved' || link.targetPath === null}
                title={link.status === 'resolved' && link.targetPath !== null
                  ? t.inspector.openTitle(link.targetPath)
                  : t.inspector.linkOutside}
                onclick={() => void openFile(link.targetPath)}
              >
                <span class="link-item__raw">{link.raw}</span>
                {#if link.context}
                  <small class="link-item__context">{link.context}</small>
                {/if}
                {#if link.status !== 'resolved'}
                  <span class="link-item__badge">
                    {linkStatusLabel(link.status, link.candidates.length)}
                  </span>
                {:else if link.targetPath}
                  <small class="link-item__target">{link.targetPath}</small>
                {/if}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="block" aria-labelledby="backlinks-title">
      <header class="block__header">
        <h3 id="backlinks-title" class="block__title">
          <Icon name="link" size={14} /> {t.inspector.backlinks}
        </h3>
        <span class="block__count">{formatNumber(selected.backlinks.length, locale)}</span>
      </header>

      {#if backlinkGroups.length === 0}
        <p class="block__empty">{t.inspector.backlinksEmpty}</p>
      {:else}
        <div class="backlink-groups">
          {#each backlinkGroups as group (group.sourcePath)}
            <div class="backlink-group">
              <button
                type="button"
                class="backlink-source"
                title={t.inspector.openTitle(group.sourcePath)}
                onclick={() => void openFile(group.sourcePath)}
              >
                <Icon name="note" size={13} />
                <span>{group.sourceTitle}</span>
              </button>
              <ul class="backlink-excerpts">
                {#each group.items as item, index (`${item.raw}-${index}`)}
                  <li>
                    {#if item.context}
                      <span class="backlink-context">{item.context}</span>
                    {/if}
                    <p class="backlink-excerpt">{item.excerpt}</p>
                  </li>
                {/each}
              </ul>
            </div>
          {/each}
        </div>
      {/if}
    </section>

    <section class="block" aria-labelledby="tags-title">
      <header class="block__header">
        <h3 id="tags-title" class="block__title">
          <Icon name="hash" size={14} /> {t.inspector.fileTags}
        </h3>
        <span class="block__count">{formatNumber(selected.tags.length, locale)}</span>
      </header>

      {#if selected.tags.length === 0}
        <p class="block__empty">{t.inspector.fileTagsEmpty}</p>
      {:else}
        <div class="tag-chips">
          {#each selected.tags as tag (tag)}
            <button
              type="button"
              class="tag-chip"
              class:tag-chip--active={session.tagFilter === tag}
              aria-pressed={session.tagFilter === tag}
              onclick={() => session.toggleTag(tag)}
            >
              #{tag}
            </button>
          {/each}
        </div>
      {/if}
    </section>
  </div>
{/if}

<style>
  .details {
    display: flex;
    flex-direction: column;
    gap: 18px;
    min-width: 0;
  }

  .summary {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .summary__icon {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
  }

  .summary__icon--note {
    color: var(--accent);
  }

  .summary__icon--kanban {
    color: var(--pomodoro);
  }

  .summary__icon--board {
    color: var(--success);
  }

  .summary__text {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .summary__kind {
    color: var(--text-muted);
    font-size: 0.64rem;
    font-weight: 650;
    letter-spacing: 0.09em;
    text-transform: uppercase;
  }

  .summary__text strong {
    color: var(--text-primary);
    font-size: 0.86rem;
    font-weight: 630;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .summary__text code {
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.67rem;
    overflow-wrap: anywhere;
  }

  .issue {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 9px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--warning);
    background: color-mix(in srgb, var(--warning) 9%, transparent);
    color: var(--warning);
    font-size: 0.73rem;
    line-height: 1.45;
  }

  .block {
    display: flex;
    flex-direction: column;
    gap: 9px;
    min-width: 0;
  }

  .block + .block {
    padding-top: 16px;
    border-top: 1px solid var(--border-subtle);
  }

  .block__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .block__title {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    margin: 0;
    color: var(--text-secondary);
    font-size: 0.75rem;
    font-weight: 620;
  }

  .block__count {
    min-width: 22px;
    padding: 2px 6px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-muted);
    font-size: 0.65rem;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  .block__empty {
    color: var(--text-muted);
    font-size: 0.73rem;
    line-height: 1.5;
  }

  .link-list,
  .backlink-excerpts {
    display: flex;
    flex-direction: column;
    gap: 5px;
    list-style: none;
  }

  .link-item {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 9px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-primary);
    text-align: left;
    transition:
      border-color var(--transition-fast),
      background var(--transition-fast);
  }

  .link-item:hover:not(:disabled) {
    border-color: var(--border-accent);
    background: var(--bg-hover);
  }

  .link-item:disabled {
    cursor: default;
    opacity: 0.82;
  }

  .link-item--inactive {
    border-style: dashed;
  }

  .link-item__raw {
    color: var(--text-primary);
    font-family: var(--font-mono);
    font-size: 0.72rem;
    overflow-wrap: anywhere;
  }

  .link-item__target,
  .link-item__context {
    color: var(--text-muted);
    font-size: 0.67rem;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }

  .link-item__badge {
    align-self: flex-start;
    margin-top: 2px;
    padding: 2px 6px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--warning) 14%, transparent);
    color: var(--warning);
    font-size: 0.64rem;
    font-weight: 600;
  }

  .backlink-groups {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .backlink-group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .backlink-source {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    align-self: flex-start;
    max-width: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--accent);
    font-size: 0.76rem;
    font-weight: 600;
    text-align: left;
  }

  .backlink-source:hover {
    color: var(--accent-hover);
    text-decoration: underline;
  }

  .backlink-source span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .backlink-group ul {
    padding-left: 9px;
    border-left: 2px solid var(--border-subtle);
  }

  .backlink-excerpts li {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .backlink-context {
    color: var(--text-muted);
    font-size: 0.65rem;
    font-weight: 560;
  }

  .backlink-excerpt {
    color: var(--text-secondary);
    font-size: 0.72rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .tag-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .tag-chip {
    height: 27px;
    padding: 0 9px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 0.73rem;
    font-weight: 560;
  }

  .tag-chip:hover {
    border-color: var(--border-strong);
    background: var(--bg-hover);
  }

  .tag-chip--active {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }
</style>
