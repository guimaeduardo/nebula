<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import type { CalendarItem } from './calendarItems';
  import { formatLongDate, itemKindLabel } from './calendarItems';

  interface Props {
    dateKey: string;
    items: CalendarItem[];
    hasKanban: boolean;
    onNewNote: () => void;
    onNewCard: () => void;
    onNewEvent: () => void;
    onOpenItem: (item: CalendarItem) => void;
  }

  let { dateKey, items, hasKanban, onNewNote, onNewCard, onNewEvent, onOpenItem }: Props = $props();

  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);
  const hasDailyNote = $derived(items.some((item) => item.kind === 'note'));
  const dateLabel = $derived(formatLongDate(dateKey, locale));
  const countLabel = $derived(
    items.length === 0
      ? t.calendar.noItemsTitle
      : t.calendar.itemsCount(items.length, formatNumber(items.length, locale))
  );
</script>

<aside class="day-panel" aria-label={t.calendar.dayItemsAria(dateLabel)}>
  <header class="day-panel__header">
    <p class="day-panel__eyebrow">{t.calendar.selectedDay}</p>
    <h2 class="day-panel__title">{dateLabel}</h2>
    <p class="day-panel__count">{countLabel}</p>
  </header>

  <div class="day-panel__actions">
    <button type="button" class="action action--primary" onclick={onNewNote}>
      <Icon name="note" size={15} />
      <span>{hasDailyNote ? t.calendar.openDailyNote : t.calendar.newDailyNote}</span>
    </button>
    <button
      type="button"
      class="action"
      disabled={!hasKanban}
      title={hasKanban ? t.calendar.createCardWithDateTitle : t.calendar.createKanbanPromptTitle}
      onclick={onNewCard}
    >
      <Icon name="kanban" size={15} />
      <span>{t.calendar.newCard}</span>
    </button>
    <button type="button" class="action" onclick={onNewEvent}>
      <Icon name="calendar" size={15} />
      <span>{t.calendar.newEvent}</span>
    </button>
  </div>

  {#if !hasKanban}
    <p class="day-panel__hint">{t.calendar.kanbanHint}</p>
  {/if}

  {#if items.length === 0}
    <div class="day-panel__empty">
      <span class="day-panel__empty-icon"><Icon name="calendar" size={20} /></span>
      <p>{t.calendar.emptyDay}</p>
    </div>
  {:else}
    <ul class="day-panel__list">
      {#each items as item (item.id)}
        <li>
          <button type="button" class="entry entry--{item.kind}" onclick={() => onOpenItem(item)}>
            <span class="entry__top">
              <span class="entry__kind">{itemKindLabel(item.kind, locale)}</span>
              {#if item.time}
                <span class="entry__time">{item.time}</span>
              {/if}
            </span>
            <span class="entry__title">{item.title}</span>
            {#if item.detail}
              <span class="entry__detail">{item.detail}</span>
            {/if}
            {#if item.tags.length > 0}
              <span class="entry__tags">
                {#each item.tags.slice(0, 3) as tag (tag)}
                  <span>#{tag}</span>
                {/each}
              </span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</aside>

<style>
  .day-panel {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-height: 0;
    padding: 16px;
    border-left: 1px solid var(--border-subtle);
    background: var(--bg-sidebar);
    overflow-y: auto;
  }

  .day-panel__eyebrow {
    color: var(--accent);
    font-size: 0.66rem;
    font-weight: 650;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  .day-panel__title {
    margin-top: 4px;
    font-size: 0.94rem;
    font-weight: 660;
    line-height: 1.35;
  }

  .day-panel__count {
    margin-top: 3px;
    color: var(--text-muted);
    font-size: 0.72rem;
  }

  .day-panel__actions {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .action {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 34px;
    padding: 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    color: var(--text-secondary);
    font-size: 0.76rem;
    font-weight: 580;
    text-align: left;
  }

  .action:hover:not(:disabled) {
    border-color: var(--border-accent);
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .action:disabled {
    opacity: 0.5;
  }

  .action--primary {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  .day-panel__hint {
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    border: 1px dashed var(--border-strong);
    color: var(--text-muted);
    font-size: 0.7rem;
    line-height: 1.45;
  }

  .day-panel__empty {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    padding: 14px;
    border-radius: var(--radius-md);
    border: 1px dashed var(--border-strong);
    color: var(--text-muted);
    font-size: 0.75rem;
    line-height: 1.5;
  }

  .day-panel__empty-icon {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: var(--radius-sm);
    background: var(--bg-elevated);
    color: var(--text-muted);
  }

  .day-panel__list {
    display: flex;
    flex-direction: column;
    gap: 7px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .entry {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 100%;
    padding: 9px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    border-left: 3px solid var(--accent);
    background: var(--bg-elevated);
    color: var(--text-primary);
    text-align: left;
  }

  .entry:hover {
    border-color: var(--border-strong);
    border-left-color: var(--accent);
    background: var(--bg-hover);
  }

  .entry--card {
    border-left-color: var(--warning);
  }

  .entry--event {
    border-left-color: var(--success);
  }

  .entry--pomodoro {
    border-left-color: var(--pomodoro);
  }

  .entry__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .entry__kind {
    color: var(--text-muted);
    font-size: 0.62rem;
    font-weight: 650;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .entry__time {
    color: var(--text-muted);
    font-size: 0.67rem;
    font-variant-numeric: tabular-nums;
  }

  .entry__title {
    font-size: 0.78rem;
    font-weight: 600;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .entry__detail {
    color: var(--text-secondary);
    font-size: 0.71rem;
    line-height: 1.45;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .entry__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    color: var(--accent);
    font-size: 0.66rem;
  }

  @media (max-width: 980px) {
    .day-panel {
      border-left: 0;
      border-top: 1px solid var(--border-subtle);
    }

    .day-panel__actions {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  @media (max-width: 620px) {
    .day-panel__actions {
      grid-template-columns: 1fr;
    }
  }
</style>
