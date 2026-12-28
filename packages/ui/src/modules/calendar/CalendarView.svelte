<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import {
    addCalendarDays,
    addCalendarMonths,
    buildMonthGrid,
    buildWeek,
    calendarDateKey,
    isCalendarDateKey,
    parseKanbanFile
  } from '@nebula/shared';
  import Icon from '#lib/components/Icon.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import CalendarCardDialog from './CalendarCardDialog.svelte';
  import CalendarDayPanel from './CalendarDayPanel.svelte';
  import CalendarEventDialog from './CalendarEventDialog.svelte';
  import CalendarMonth from './CalendarMonth.svelte';
  import CalendarWeek from './CalendarWeek.svelte';
  import {
    buildCalendarItems,
    formatMonthYear,
    formatWeekRange,
    groupItemsByDate,
    type CalendarItem
  } from './calendarItems';

  type ViewMode = 'month' | 'week';

  interface Notice {
    tone: 'info' | 'error';
    text: string;
  }

  const workspace = getWorkspaceController();
  const session = workspace.session;
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);

  const todayDate = calendarDateKey(new Date());
  const initialDate = untrack(() => {
    const saved = session.returnToCalendar?.dateKey;
    return saved !== undefined && isCalendarDateKey(saved) ? saved : todayDate;
  });

  let viewMode = $state<ViewMode>('month');
  let anchorDate = $state(initialDate);
  let selectedDate = $state(initialDate);
  let eventDialog = $state<{ dateKey: string; eventId: string | null } | null>(null);
  let cardDate = $state<string | null>(null);
  let notice = $state<Notice | null>(null);
  let noticeTimer: ReturnType<typeof setTimeout> | null = null;

  const items = $derived(
    buildCalendarItems(session.snapshot.calendarEntries, session.calendar, locale)
  );
  const itemsByDate = $derived(groupItemsByDate(items));
  const days = $derived(
    viewMode === 'month' ? buildMonthGrid(anchorDate) : buildWeek(anchorDate)
  );
  const selectedItems = $derived(itemsByDate.get(selectedDate) ?? []);
  const rangeLabel = $derived.by(() => {
    if (viewMode === 'month') {
      return formatMonthYear(anchorDate, locale);
    }
    const first = days[0] ?? anchorDate;
    const last = days[days.length - 1] ?? anchorDate;
    return formatWeekRange(first, last, locale);
  });

  const hasKanban = $derived.by(() => {
    const files = session.snapshot.files;
    for (const file of files) {
      if (file.kind !== 'kanban') {
        continue;
      }
      const raw = session.getSourceContent(file.path);
      if (raw === null) {
        continue;
      }
      try {
        const kanban = parseKanbanFile(JSON.parse(raw));
        if (kanban !== null && kanban.columns.length > 0) {
          return true;
        }
      } catch {
        // Ignora kanbans inválidos.
      }
    }
    return false;
  });

  const editingEvent = $derived(
    eventDialog?.eventId !== null && eventDialog?.eventId !== undefined
      ? (session.calendar.events.find((event) => event.id === eventDialog?.eventId) ?? null)
      : null
  );

  const saveLabel = $derived(
    session.saveStatus === 'saving'
      ? t.calendar.saveSaving
      : session.saveStatus === 'saved'
        ? t.calendar.saveSaved
        : session.saveStatus === 'error'
          ? t.calendar.saveNotSaved
          : t.calendar.saveIdle
  );

  function clearNoticeTimer(): void {
    if (noticeTimer !== null) {
      clearTimeout(noticeTimer);
      noticeTimer = null;
    }
  }

  function showNotice(text: string, tone: Notice['tone'] = 'info'): void {
    clearNoticeTimer();
    notice = { tone, text };
    noticeTimer = setTimeout(() => {
      notice = null;
      noticeTimer = null;
    }, 6500);
  }

  onDestroy(() => {
    clearNoticeTimer();
  });

  function setSelectedDate(day: string): void {
    selectedDate = day;
    session.rememberCalendarDate(day);
  }

  function selectDay(day: string): void {
    if (isCalendarDateKey(day)) {
      setSelectedDate(day);
    }
  }

  function shiftPeriod(direction: -1 | 1): void {
    const next =
      viewMode === 'month'
        ? addCalendarMonths(anchorDate, direction)
        : addCalendarDays(anchorDate, direction * 7);
    anchorDate = next;
    setSelectedDate(next);
  }

  function goToday(): void {
    anchorDate = todayDate;
    setSelectedDate(todayDate);
  }

  function setViewMode(mode: ViewMode): void {
    if (mode === viewMode) {
      return;
    }
    anchorDate = selectedDate;
    viewMode = mode;
  }

  async function createDailyNote(): Promise<void> {
    const result = await session.createDailyNote(selectedDate);
    if (!result.ok) {
      showNotice(result.message, 'error');
    }
  }

  function openNewEvent(): void {
    eventDialog = { dateKey: selectedDate, eventId: null };
  }

  function openNewCard(): void {
    if (!hasKanban) {
      showNotice(t.calendar.kanbanRequired, 'error');
      return;
    }
    cardDate = selectedDate;
  }

  function openItem(item: CalendarItem): void {
    if (item.kind === 'event' && item.eventId !== null) {
      eventDialog = { dateKey: item.date, eventId: item.eventId };
      return;
    }
    if (item.path !== null) {
      void session.selectFileFromCalendar(item.path, selectedDate).then((opened) => {
        if (!opened) {
          showNotice(session.saveError ?? t.calendar.openItemError, 'error');
        }
      });
      return;
    }
    showNotice(
      item.detail.length > 0
        ? t.calendar.focusWithoutLinkDetail(item.detail)
        : t.calendar.focusWithoutLink,
      'info'
    );
  }
</script>

<section class="calendar" aria-label={t.calendar.projectAria}>
  <header class="calendar__toolbar">
    <div class="calendar__heading">
      <span class="calendar__heading-icon"><Icon name="calendar" size={18} /></span>
      <div class="calendar__heading-text">
        <p class="calendar__eyebrow">{t.calendar.eyebrow}</p>
        <div class="calendar__period">
          <button
            type="button"
            class="icon-button icon-button--small"
            aria-label={t.calendar.previousPeriod}
            title={t.calendar.previousPeriod}
            onclick={() => shiftPeriod(-1)}
          >
            <Icon name="chevron-left" size={16} />
          </button>
          <h1 class="calendar__title">{rangeLabel}</h1>
          <button
            type="button"
            class="icon-button icon-button--small"
            aria-label={t.calendar.nextPeriod}
            title={t.calendar.nextPeriod}
            onclick={() => shiftPeriod(1)}
          >
            <Icon name="chevron-right" size={16} />
          </button>
        </div>
      </div>
    </div>

    <div class="calendar__controls">
      <span class="save-state" class:save-state--error={session.saveStatus === 'error'}>
        {saveLabel}
      </span>

      <button type="button" class="today-button" onclick={goToday}>{t.calendar.today}</button>

      <div class="mode-switch" role="group" aria-label={t.calendar.viewModeAria}>
        <button
          type="button"
          class:mode-switch__active={viewMode === 'month'}
          aria-pressed={viewMode === 'month'}
          onclick={() => setViewMode('month')}
        >
          {t.calendar.month}
        </button>
        <button
          type="button"
          class:mode-switch__active={viewMode === 'week'}
          aria-pressed={viewMode === 'week'}
          onclick={() => setViewMode('week')}
        >
          {t.calendar.week}
        </button>
      </div>
    </div>
  </header>

  {#if session.calendarError}
    <div class="calendar__banner calendar__banner--warning" role="alert">
      <Icon name="warning" size={15} />
      <span>{session.calendarError}</span>
    </div>
  {/if}

  {#if notice}
    <div
      class="calendar__banner calendar__banner--{notice.tone}"
      role={notice.tone === 'error' ? 'alert' : 'status'}
    >
      <span>{notice.text}</span>
      <button
        type="button"
        aria-label={t.common.closeNotice}
        title={t.common.closeNotice}
        onclick={() => {
          clearNoticeTimer();
          notice = null;
        }}
      >
        <Icon name="x" size={13} />
      </button>
    </div>
  {/if}

  <div class="calendar__body">
    <div class="calendar__main">
      {#if viewMode === 'month'}
        <CalendarMonth
          {days}
          anchorDate={anchorDate}
          {selectedDate}
          {todayDate}
          {itemsByDate}
          onSelectDay={selectDay}
          onOpenItem={openItem}
        />
      {:else}
        <CalendarWeek
          {days}
          {selectedDate}
          {todayDate}
          {itemsByDate}
          onSelectDay={selectDay}
          onOpenItem={openItem}
        />
      {/if}
    </div>

    <CalendarDayPanel
      dateKey={selectedDate}
      items={selectedItems}
      {hasKanban}
      onNewNote={() => void createDailyNote()}
      onNewCard={openNewCard}
      onNewEvent={openNewEvent}
      onOpenItem={openItem}
    />
  </div>

  {#if eventDialog}
    {#key `${eventDialog.dateKey}:${eventDialog.eventId ?? 'novo'}`}
      <CalendarEventDialog
        dateKey={eventDialog.dateKey}
        event={editingEvent}
        onClose={() => (eventDialog = null)}
        onFeedback={showNotice}
      />
    {/key}
  {/if}

  {#if cardDate !== null}
    {#key cardDate}
      <CalendarCardDialog
        dateKey={cardDate}
        onClose={() => (cardDate = null)}
        onFeedback={showNotice}
      />
    {/key}
  {/if}
</section>

<style>
  .calendar {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
  }

  .calendar__toolbar {
    flex: 0 0 auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 18px;
    border-bottom: 1px solid var(--border-subtle);
    background: color-mix(in srgb, var(--bg-sidebar) 72%, transparent);
  }

  .calendar__heading {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .calendar__heading-icon {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    flex: 0 0 auto;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  .calendar__eyebrow {
    color: var(--text-muted);
    font-size: 0.65rem;
    font-weight: 650;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  .calendar__period {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .calendar__period .icon-button {
    flex: 0 0 auto;
  }

  .calendar__title {
    margin-top: 1px;
    font-size: clamp(1.05rem, 2vw, 1.3rem);
    font-weight: 680;
    line-height: 1.2;
    letter-spacing: -0.015em;
    white-space: nowrap;
  }

  .calendar__controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }

  .save-state {
    color: var(--text-muted);
    font-size: 0.69rem;
  }

  .save-state--error {
    color: var(--danger);
  }

  .today-button {
    min-height: 32px;
    padding: 0 12px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--bg-elevated);
    color: var(--text-secondary);
    font-size: 0.74rem;
    font-weight: 600;
  }

  .today-button:hover {
    border-color: var(--border-strong);
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .mode-switch {
    display: inline-flex;
    padding: 2px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
  }

  .mode-switch button {
    min-height: 28px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-muted);
    font-size: 0.72rem;
    font-weight: 600;
  }

  .mode-switch button:hover {
    color: var(--text-primary);
  }

  .mode-switch .mode-switch__active {
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  .calendar__banner {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 14px;
    border-bottom: 1px solid var(--border-subtle);
    font-size: 0.75rem;
    line-height: 1.4;
  }

  .calendar__banner span {
    flex: 1 1 auto;
    min-width: 0;
  }

  .calendar__banner button {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: inherit;
  }

  .calendar__banner button:hover {
    background: var(--bg-hover);
  }

  .calendar__banner--info {
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  .calendar__banner--error {
    border-bottom-color: var(--danger);
    background: color-mix(in srgb, var(--danger) 10%, var(--bg-sidebar));
    color: var(--danger);
  }

  .calendar__banner--warning {
    border-bottom-color: var(--warning);
    background: color-mix(in srgb, var(--warning) 10%, var(--bg-sidebar));
    color: var(--warning);
  }

  .calendar__body {
    flex: 1 1 auto;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 292px;
  }

  .calendar__main {
    display: flex;
    min-width: 0;
    min-height: 0;
    background: var(--bg-elevated);
  }

  @media (max-width: 980px) {
    .calendar {
      height: auto;
      min-height: 100%;
    }

    .calendar__body {
      grid-template-columns: 1fr;
      grid-template-rows: minmax(420px, 62vh) auto;
      overflow-y: auto;
    }
  }

  @media (max-width: 640px) {
    .calendar__toolbar {
      padding: 12px 12px;
    }

    .calendar__controls {
      width: 100%;
      justify-content: space-between;
    }

    .save-state {
      display: none;
    }
  }
</style>
