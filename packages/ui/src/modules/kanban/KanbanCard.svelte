<script lang="ts">
  import { calendarDateKey, type KanbanCard } from '@nebula/shared';
  import Icon from '#lib/components/Icon.svelte';
  import { formatDate, formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { resolveCardColor } from '#lib/themes/cardColors.ts';
  import KanbanRichText from './KanbanRichText.svelte';

  interface Props {
    card: KanbanCard;
    columnId: string;
    dropBefore: boolean;
    dragging: boolean;
    onOpen: (cardId: string) => void;
    onOpenLinkedNote: (path: string) => void;
    onOpenWikilink: (target: string) => void;
    onDragStart: (event: PointerEvent, cardId: string, columnId: string) => void;
  }

  let {
    card,
    columnId,
    dropBefore,
    dragging,
    onOpen,
    onOpenLinkedNote,
    onOpenWikilink,
    onDragStart
  }: Props = $props();
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);

  const cardColor = $derived(resolveCardColor(card.color));
  const doneCount = $derived(card.checklist.filter((item) => item.done).length);
  const totalCount = $derived(card.checklist.length);
  const allDone = $derived(totalCount > 0 && doneCount === totalCount);

  const dueLabel = $derived.by(() => {
    const raw = card.dueDate ?? null;
    if (raw === null || raw.length === 0) {
      return null;
    }
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (match === null) {
      return raw;
    }
    const date = new Date(`${raw}T00:00:00`);
    if (Number.isNaN(date.getTime())) {
      return raw;
    }
    return formatDate(date, locale, { day: '2-digit', month: 'short' });
  });

  const overdue = $derived.by(() => {
    const raw = card.dueDate ?? null;
    if (raw === null || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      return false;
    }
    return raw < calendarDateKey(new Date());
  });

  const linkedLabel = $derived.by(() => {
    const raw = card.linkedNote ?? null;
    if (raw === null || raw.length === 0) {
      return null;
    }
    const slash = raw.lastIndexOf('/');
    const base = slash === -1 ? raw : raw.slice(slash + 1);
    return base.replace(/\.md$/i, '');
  });

  function handleKeydown(event: KeyboardEvent): void {
    if (event.target !== event.currentTarget) {
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen(card.id);
    }
  }

  function handleDragPointerDown(event: PointerEvent): void {
    event.stopPropagation();
    onDragStart(event, card.id, columnId);
  }
</script>

<article
  class="card"
  class:card--dragging={dragging}
  class:card--drop-before={dropBefore}
  data-kanban-card={card.id}
  data-card-color={cardColor?.id}
  data-card-polarity={cardColor?.polarity}
>
  <div
    class="card__main"
    role="button"
    tabindex="0"
    aria-label={t.kanban.card.editAria(card.title)}
    onclick={() => onOpen(card.id)}
    onkeydown={handleKeydown}
  >
    <div class="card__title">
      <KanbanRichText text={card.title} variant="title" {onOpenWikilink} />
    </div>

    {#if totalCount > 0 || dueLabel !== null || card.tags.length > 0}
      <div class="card__meta">
        {#if totalCount > 0}
          <span class="badge" class:badge--done={allDone} title={t.kanban.editor.checklist}>
            <Icon name="check" size={11} />
            {formatNumber(doneCount, locale)}/{formatNumber(totalCount, locale)}
          </span>
        {/if}
        {#if dueLabel !== null}
          <span class="badge" class:badge--overdue={overdue} title={card.dueDate ?? undefined}>
            <Icon name="calendar" size={11} />
            {dueLabel}
          </span>
        {/if}
        {#each card.tags.slice(0, 3) as tag (tag)}
          <span class="tag">#{tag}</span>
        {/each}
        {#if card.tags.length > 3}
          <span class="tag tag--more">{t.kanban.card.moreTags(formatNumber(card.tags.length - 3, locale))}</span>
        {/if}
      </div>
    {/if}

    {#if linkedLabel !== null && card.linkedNote !== undefined && card.linkedNote !== null}
      <button
        type="button"
        class="card__linked"
        title={t.kanban.card.openTitle(card.linkedNote)}
        onclick={(event) => {
          event.stopPropagation();
          onOpenLinkedNote(card.linkedNote ?? '');
        }}
      >
        <Icon name="link" size={11} />
        <span>{linkedLabel}</span>
      </button>
    {/if}
  </div>

  <button
    type="button"
    class="card__handle"
    aria-label={t.kanban.card.dragAria(card.title)}
    title={t.kanban.card.dragTitle}
    onpointerdown={handleDragPointerDown}
  >
    <Icon name="grip" size={14} />
  </button>
</article>

<style>
  .card {
    position: relative;
    display: flex;
    align-items: stretch;
    gap: 2px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--card-border, var(--border-subtle));
    background: var(--card-bg, var(--bg-elevated));
    box-shadow: var(--shadow-sm);
    transition:
      border-color var(--transition-fast),
      opacity var(--transition-fast);
  }

  .card:hover {
    border-color: var(--card-border, var(--border-strong));
  }

  .card--dragging {
    opacity: 0.32;
    border-style: dashed;
  }

  .card--drop-before::before {
    content: '';
    position: absolute;
    top: -5px;
    left: 0;
    right: 0;
    height: 2px;
    border-radius: var(--radius-pill);
    background: var(--accent);
    box-shadow: 0 0 8px var(--accent);
  }

  .card__main {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 9px 4px 9px 10px;
    cursor: pointer;
    border-radius: var(--radius-sm);
  }

  .card__main:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }

  .card__title {
    color: var(--card-text, var(--text-primary));
    font-size: 0.79rem;
    font-weight: 590;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }

  .card__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }

  .badge {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 1px 5px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--card-border, var(--border-subtle));
    background: var(--card-counter-bg, var(--bg-input));
    color: var(--card-counter-text, var(--text-muted));
    font-size: 0.63rem;
    font-weight: 580;
    font-variant-numeric: tabular-nums;
    line-height: 1.5;
  }

  .badge--done {
    color: var(--success);
    border-color: color-mix(in srgb, var(--success) 35%, transparent);
  }

  .badge--overdue {
    color: var(--danger);
    border-color: color-mix(in srgb, var(--danger) 35%, transparent);
  }

  .card[data-card-color] .badge--done,
  .card[data-card-color] .badge--overdue {
    color: var(--card-counter-text, var(--text-muted));
    border-color: var(--card-border, var(--border-subtle));
  }

  .tag {
    display: inline-flex;
    align-items: center;
    padding: 1px 5px;
    border-radius: var(--radius-xs);
    background: var(--card-chip-bg, var(--bg-accent-soft));
    color: var(--card-chip-text, var(--accent));
    font-size: 0.62rem;
    font-weight: 560;
    line-height: 1.5;
  }

  .tag--more {
    background: var(--card-counter-bg, var(--bg-input));
    color: var(--card-counter-text, var(--text-muted));
  }

  .card__linked {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    align-self: flex-start;
    max-width: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--card-link, var(--accent));
    font-size: 0.65rem;
    font-weight: 560;
    text-align: left;
  }

  .card__linked span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card__linked:hover {
    color: var(--card-link, var(--accent-hover));
    text-decoration: underline;
  }

  .card__handle {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 24px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--card-drag, var(--text-muted));
    opacity: 0.55;
    cursor: grab;
    touch-action: none;
    transition:
      opacity var(--transition-fast),
      background-color var(--transition-fast);
  }

  .card:hover .card__handle,
  .card__handle:focus-visible {
    opacity: 1;
  }

  .card__handle:hover {
    background: color-mix(in srgb, var(--card-drag, var(--text-secondary)) 18%, transparent);
    color: var(--card-text, var(--text-secondary));
  }

  .card__handle:active {
    cursor: grabbing;
  }
</style>
