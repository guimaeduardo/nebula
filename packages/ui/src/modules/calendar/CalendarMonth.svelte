<script lang="ts">
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import type { CalendarItem } from './calendarItems';
  import { formatLongDate, getWeekdayLabels } from './calendarItems';

  interface Props {
    days: string[];
    anchorDate: string;
    selectedDate: string;
    todayDate: string;
    itemsByDate: ReadonlyMap<string, CalendarItem[]>;
    onSelectDay: (date: string) => void;
    onOpenItem: (item: CalendarItem) => void;
  }

  let {
    days,
    anchorDate,
    selectedDate,
    todayDate,
    itemsByDate,
    onSelectDay,
    onOpenItem
  }: Props = $props();

  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);
  const weekdays = $derived(getWeekdayLabels(locale));
</script>

<div class="month">
  <div class="month__weekdays" aria-hidden="true">
    {#each weekdays as weekday (weekday)}
      <span>{weekday}</span>
    {/each}
  </div>

  <div class="month__grid" role="grid" aria-label={t.calendar.monthAria}>
    {#each days as day (day)}
      {@const items = itemsByDate.get(day) ?? []}
      {@const outside = day.slice(0, 7) !== anchorDate.slice(0, 7)}
      <div
        class="cell"
        class:cell--outside={outside}
        class:cell--selected={day === selectedDate}
        class:cell--today={day === todayDate}
        role="gridcell"
      >
        <button
          type="button"
          class="cell__day"
          aria-pressed={day === selectedDate}
          aria-label={t.calendar.selectDay(formatLongDate(day, locale))}
          onclick={() => onSelectDay(day)}
        >
          <span class="cell__number">{formatNumber(Number(day.slice(8, 10)), locale)}</span>
          {#if day === todayDate}
            <span class="cell__today">{t.calendar.todayShort}</span>
          {/if}
        </button>

        <div class="cell__items">
          {#each items.slice(0, 3) as item (item.id)}
            <button
              type="button"
              class="item item--{item.kind}"
              title={item.time ? `${item.time} · ${item.title}` : item.title}
              onclick={() => onOpenItem(item)}
            >
              {#if item.time}
                <span class="item__time">{item.time}</span>
              {/if}
              <span class="item__title">{item.title}</span>
            </button>
          {/each}
          {#if items.length > 3}
            <button type="button" class="cell__more" onclick={() => onSelectDay(day)}>
              {t.calendar.moreItems(formatNumber(items.length - 3, locale))}
            </button>
          {/if}
        </div>
      </div>
    {/each}
  </div>
</div>

<style>
  .month {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    display: flex;
    flex-direction: column;
  }

  .month__weekdays,
  .month__grid {
    min-width: 640px;
  }

  .month__weekdays {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    border-bottom: 1px solid var(--border-subtle);
    background: var(--bg-sidebar);
  }

  .month__weekdays span {
    padding: 7px 8px;
    color: var(--text-muted);
    font-size: 0.66rem;
    font-weight: 650;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .month__grid {
    flex: 1 1 auto;
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    grid-auto-rows: minmax(104px, 1fr);
    gap: 1px;
    background: var(--border-subtle);
  }

  .cell {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    min-height: 0;
    padding: 5px;
    background: var(--bg-elevated);
  }

  .cell--outside {
    background: color-mix(in srgb, var(--bg-sidebar) 72%, var(--bg-elevated));
  }

  .cell--outside .cell__number,
  .cell--outside .cell__items {
    opacity: 0.58;
  }

  .cell--selected {
    box-shadow: inset 0 0 0 1px var(--border-accent);
    background: color-mix(in srgb, var(--bg-accent-soft) 65%, var(--bg-elevated));
  }

  .cell__day {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    width: 100%;
    padding: 2px 3px;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-secondary);
    text-align: left;
  }

  .cell__day:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .cell__number {
    display: inline-grid;
    place-items: center;
    min-width: 23px;
    height: 23px;
    border-radius: 50%;
    font-size: 0.75rem;
    font-weight: 620;
    font-variant-numeric: tabular-nums;
  }

  .cell--today .cell__number {
    background: var(--accent);
    color: var(--accent-contrast);
  }

  .cell__today {
    color: var(--accent);
    font-size: 0.61rem;
    font-weight: 650;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .cell__items {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .item {
    display: flex;
    align-items: baseline;
    gap: 4px;
    width: 100%;
    min-width: 0;
    padding: 3px 5px;
    border: 0;
    border-left: 2px solid var(--accent);
    border-radius: 4px;
    background: var(--bg-accent-soft);
    color: var(--text-primary);
    font-size: 0.67rem;
    line-height: 1.25;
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

  .item__time {
    flex: 0 0 auto;
    color: var(--text-muted);
    font-size: 0.61rem;
    font-variant-numeric: tabular-nums;
  }

  .item__title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cell__more {
    align-self: flex-start;
    padding: 1px 4px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--text-muted);
    font-size: 0.63rem;
    font-weight: 600;
  }

  .cell__more:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
</style>
