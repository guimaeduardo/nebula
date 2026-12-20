<script lang="ts">
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import type { CalendarItem } from './calendarItems';
  import { formatLongDate, formatWeekday } from './calendarItems';

  interface Props {
    days: string[];
    selectedDate: string;
    todayDate: string;
    itemsByDate: ReadonlyMap<string, CalendarItem[]>;
    onSelectDay: (date: string) => void;
    onOpenItem: (item: CalendarItem) => void;
  }

  let { days, selectedDate, todayDate, itemsByDate, onSelectDay, onOpenItem }: Props = $props();
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);
</script>

<div class="week">
  <div class="week__grid" role="grid" aria-label={t.calendar.weekAria}>
    {#each days as day (day)}
      {@const items = itemsByDate.get(day) ?? []}
      <div
        class="week-day"
        class:week-day--selected={day === selectedDate}
        class:week-day--today={day === todayDate}
        role="gridcell"
      >
        <button
          type="button"
          class="week-day__header"
          aria-pressed={day === selectedDate}
          aria-label={t.calendar.selectDay(formatLongDate(day, locale))}
          onclick={() => onSelectDay(day)}
        >
          <span class="week-day__weekday">{formatWeekday(day, locale)}</span>
          <span class="week-day__number">{formatNumber(Number(day.slice(8, 10)), locale)}</span>
          {#if day === todayDate}
            <span class="week-day__today">{t.calendar.todayShort}</span>
          {/if}
        </button>

        <div class="week-day__items">
          {#each items as item (item.id)}
            <button
              type="button"
              class="item item--{item.kind}"
              title={item.time ? `${item.time} · ${item.title}` : item.title}
              onclick={() => onOpenItem(item)}
            >
              <span class="item__heading">
                {#if item.time}
                  <span class="item__time">{item.time}</span>
                {/if}
                <span class="item__title">{item.title}</span>
              </span>
              {#if item.detail}
                <span class="item__detail">{item.detail}</span>
              {/if}
            </button>
          {:else}
            <span class="week-day__empty">{t.calendar.noItems}</span>
          {/each}
        </div>
      </div>
    {/each}
  </div>
</div>

<style>
  .week {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
  }

  .week__grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(118px, 1fr));
    min-width: 826px;
    min-height: 100%;
    gap: 1px;
    background: var(--border-subtle);
  }

  .week-day {
    display: flex;
    flex-direction: column;
    min-width: 0;
    background: var(--bg-elevated);
  }

  .week-day--selected {
    background: color-mix(in srgb, var(--bg-accent-soft) 60%, var(--bg-elevated));
    box-shadow: inset 0 0 0 1px var(--border-accent);
  }

  .week-day__header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    width: 100%;
    padding: 10px 9px;
    border: 0;
    border-bottom: 1px solid var(--border-subtle);
    background: transparent;
    color: var(--text-secondary);
    text-align: left;
  }

  .week-day__header:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .week-day__weekday {
    color: var(--text-muted);
    font-size: 0.68rem;
    font-weight: 650;
    letter-spacing: 0.07em;
    text-transform: uppercase;
  }

  .week-day__number {
    display: inline-grid;
    place-items: center;
    min-width: 24px;
    height: 24px;
    border-radius: 50%;
    font-size: 0.82rem;
    font-weight: 660;
    font-variant-numeric: tabular-nums;
  }

  .week-day--today .week-day__number {
    background: var(--accent);
    color: var(--accent-contrast);
  }

  .week-day__today {
    color: var(--accent);
    font-size: 0.61rem;
    font-weight: 650;
    text-transform: uppercase;
  }

  .week-day__items {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 8px;
  }

  .item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    min-width: 0;
    padding: 7px 8px;
    border: 0;
    border-left: 2px solid var(--accent);
    border-radius: var(--radius-xs);
    background: var(--bg-accent-soft);
    color: var(--text-primary);
    text-align: left;
  }

  .item:hover {
    filter: brightness(1.08);
  }

  .item--card {
    border-left-color: var(--warning);
    background: color-mix(in srgb, var(--warning) 13%, transparent);
  }

  .item--event {
    border-left-color: var(--success);
    background: color-mix(in srgb, var(--success) 13%, transparent);
  }

  .item--pomodoro {
    border-left-color: var(--pomodoro);
    background: var(--pomodoro-soft);
  }

  .item__heading {
    display: flex;
    align-items: baseline;
    gap: 5px;
    min-width: 0;
  }

  .item__time {
    flex: 0 0 auto;
    color: var(--text-muted);
    font-size: 0.64rem;
    font-variant-numeric: tabular-nums;
  }

  .item__title {
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: 0.74rem;
    font-weight: 580;
    line-height: 1.3;
  }

  .item__detail {
    color: var(--text-secondary);
    font-size: 0.68rem;
    line-height: 1.35;
  }

  .week-day__empty {
    padding: 4px 2px;
    color: var(--text-muted);
    font-size: 0.69rem;
  }
</style>
