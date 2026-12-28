<script lang="ts">
  import {
    POMODORO_LIMITS,
    type PomodoroMode,
    type PomodoroPreferences
  } from '@nebula/shared';
  import Icon from '#lib/components/Icon.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  const MODES: readonly PomodoroMode[] = ['focus', 'shortBreak', 'longBreak'];

  const workspace = getWorkspaceController();
  const pomodoro = workspace.pomodoro;
  const t = $derived(i18n.catalog);
  const collapsed = $derived(workspace.settings.pomodoroCollapsed);

  const modeLabel = $derived(t.pomodoro.modes[pomodoro.mode]);
  const timeLabel = $derived(pomodoro.formattedRemaining);
  const running = $derived(pomodoro.status === 'running');
  const paused = $derived(pomodoro.status === 'paused');
  const primaryLabel = $derived(
    running ? t.pomodoro.pause : paused ? t.pomodoro.resume : t.pomodoro.start
  );

  let settingsOpen = $state(false);
  let formError = $state<string | null>(null);
  let draft = $state({
    focusMinutes: '25',
    shortBreakMinutes: '5',
    longBreakMinutes: '15',
    longBreakEvery: '4'
  });

  function collapse(): void {
    settingsOpen = false;
    formError = null;
    workspace.setPomodoroCollapsed(true);
  }

  function expand(): void {
    workspace.setPomodoroCollapsed(false);
  }

  function toggleSettings(): void {
    if (!settingsOpen) {
      draft = {
        focusMinutes: String(pomodoro.preferences.focusMinutes),
        shortBreakMinutes: String(pomodoro.preferences.shortBreakMinutes),
        longBreakMinutes: String(pomodoro.preferences.longBreakMinutes),
        longBreakEvery: String(pomodoro.preferences.longBreakEvery)
      };
      formError = null;
    }
    settingsOpen = !settingsOpen;
  }

  function readDraftValue(raw: unknown, key: keyof PomodoroPreferences): number | null {
    // Inputs numéricos com bind:value podem entregar number, undefined ou null.
    const clean =
      typeof raw === 'string' ? raw.trim() : typeof raw === 'number' ? String(raw) : '';
    if (!/^\d+$/.test(clean)) {
      return null;
    }
    const value = Number(clean);
    const limits = POMODORO_LIMITS[key];
    return value >= limits.min && value <= limits.max ? value : null;
  }

  function applySettings(event: SubmitEvent): void {
    event.preventDefault();
    const focusMinutes = readDraftValue(draft.focusMinutes, 'focusMinutes');
    const shortBreakMinutes = readDraftValue(draft.shortBreakMinutes, 'shortBreakMinutes');
    const longBreakMinutes = readDraftValue(draft.longBreakMinutes, 'longBreakMinutes');
    const longBreakEvery = readDraftValue(draft.longBreakEvery, 'longBreakEvery');
    if (
      focusMinutes === null ||
      shortBreakMinutes === null ||
      longBreakMinutes === null ||
      longBreakEvery === null
    ) {
      formError = t.pomodoro.invalidNumbers;
      return;
    }

    const next: PomodoroPreferences = {
      focusMinutes,
      shortBreakMinutes,
      longBreakMinutes,
      longBreakEvery
    };
    if (!pomodoro.updatePreferences(next)) {
      formError = t.pomodoro.applyError;
      return;
    }
    formError = null;
    settingsOpen = false;
  }
</script>

<section
  class="pomodoro"
  class:pomodoro--collapsed={collapsed}
  aria-label={t.pomodoro.label}
>
  {#if collapsed}
    <div class="pomodoro__compact">
      <button
        type="button"
        class="pomodoro__compact-main"
        aria-expanded="false"
        aria-label={t.pomodoro.compactAria(modeLabel, timeLabel)}
        title={t.pomodoro.expandTitle}
        onclick={expand}
      >
        <span class="pomodoro__dot" class:pomodoro__dot--running={running} aria-hidden="true"></span>
        <span class="pomodoro__compact-icon" aria-hidden="true"><Icon name="timer" size={14} /></span>
        <span class="pomodoro__compact-time" aria-hidden="true">{timeLabel}</span>
        <span class="pomodoro__compact-mode" aria-hidden="true">{modeLabel}</span>
        <span class="pomodoro__compact-chevron" aria-hidden="true">
          <Icon name="chevron-down" size={14} />
        </span>
      </button>
      <button
        type="button"
        class="pomodoro__control pomodoro__control--primary pomodoro__control--compact"
        aria-label={primaryLabel}
        title={primaryLabel}
        onclick={() => pomodoro.toggle()}
      >
        <Icon name={running ? 'pause' : 'play'} size={13} />
      </button>
    </div>
  {:else}
    <div class="pomodoro__header">
      <span class="pomodoro__title">
        <span class="pomodoro__dot" class:pomodoro__dot--running={running} aria-hidden="true"></span>
        {t.pomodoro.label}
      </span>
      <div class="pomodoro__header-actions">
        <span class="pomodoro__mode">{modeLabel}</span>
        <button
          type="button"
          class="pomodoro__icon-button"
          aria-expanded={settingsOpen}
          aria-controls="pomodoro-settings"
          aria-label={t.pomodoro.configureAria}
          title={t.pomodoro.configureTitle}
          onclick={toggleSettings}
        >
          <Icon name="sliders" size={14} />
        </button>
        <button
          type="button"
          class="pomodoro__icon-button"
          aria-expanded="true"
          aria-label={t.pomodoro.collapseAria}
          title={t.pomodoro.collapseTitle}
          onclick={collapse}
        >
          <Icon name="chevron-down" size={14} />
        </button>
      </div>
    </div>

    <div class="pomodoro__main">
    <span class="pomodoro__time" aria-hidden="true">{timeLabel}</span>
    <div class="pomodoro__controls">
      <button
        type="button"
        class="pomodoro__control pomodoro__control--primary"
        aria-label={primaryLabel}
        title={primaryLabel}
        onclick={() => pomodoro.toggle()}
      >
        <Icon name={running ? 'pause' : 'play'} size={14} />
      </button>
      <button
        type="button"
        class="pomodoro__control"
        aria-label={t.pomodoro.resetAria}
        title={t.pomodoro.resetAria}
        onclick={() => pomodoro.reset()}
      >
        <Icon name="rotate-ccw" size={14} />
      </button>
    </div>
  </div>

  <div class="pomodoro__modes" role="group" aria-label={t.pomodoro.cycleAria}>
    {#each MODES as mode (mode)}
      <button
        type="button"
        class="pomodoro__mode-button"
        class:pomodoro__mode-button--active={pomodoro.mode === mode}
        aria-pressed={pomodoro.mode === mode}
        aria-label={t.pomodoro.modeButtonAria(t.pomodoro.modes[mode])}
        title={t.pomodoro.modeButtonAria(t.pomodoro.modes[mode])}
        onclick={() => pomodoro.selectMode(mode)}
      >
        {t.pomodoro.shortModes[mode]}
      </button>
    {/each}
  </div>

  <div class="pomodoro__task">
    <Icon name="link" size={13} />
    <span class="pomodoro__task-label" title={pomodoro.task?.label ?? t.pomodoro.noTask}>
      {pomodoro.task?.label ?? t.pomodoro.noTask}
    </span>
    {#if pomodoro.task}
      <button
        type="button"
        class="pomodoro__task-clear"
        aria-label={t.pomodoro.unlinkAria}
        title={t.pomodoro.unlinkTitle}
        onclick={() => pomodoro.clearTask()}
      >
        <Icon name="x" size={12} />
      </button>
    {/if}
  </div>

  {#if settingsOpen}
    <form id="pomodoro-settings" class="pomodoro__settings" onsubmit={applySettings}>
      <div class="pomodoro__settings-grid">
        <label class="pomodoro__field">
          <span>{t.pomodoro.focusMinutes}</span>
          <input
            class="pomodoro__input"
            type="number"
            inputmode="numeric"
            min={POMODORO_LIMITS.focusMinutes.min}
            max={POMODORO_LIMITS.focusMinutes.max}
            step="1"
            bind:value={draft.focusMinutes}
          />
        </label>
        <label class="pomodoro__field">
          <span>{t.pomodoro.shortBreakMinutes}</span>
          <input
            class="pomodoro__input"
            type="number"
            inputmode="numeric"
            min={POMODORO_LIMITS.shortBreakMinutes.min}
            max={POMODORO_LIMITS.shortBreakMinutes.max}
            step="1"
            bind:value={draft.shortBreakMinutes}
          />
        </label>
        <label class="pomodoro__field">
          <span>{t.pomodoro.longBreakMinutes}</span>
          <input
            class="pomodoro__input"
            type="number"
            inputmode="numeric"
            min={POMODORO_LIMITS.longBreakMinutes.min}
            max={POMODORO_LIMITS.longBreakMinutes.max}
            step="1"
            bind:value={draft.longBreakMinutes}
          />
        </label>
        <label class="pomodoro__field">
          <span>{t.pomodoro.longBreakEvery}</span>
          <input
            class="pomodoro__input"
            type="number"
            inputmode="numeric"
            min={POMODORO_LIMITS.longBreakEvery.min}
            max={POMODORO_LIMITS.longBreakEvery.max}
            step="1"
            bind:value={draft.longBreakEvery}
          />
        </label>
      </div>

      <p class="pomodoro__hint">{t.pomodoro.hint}</p>

      {#if formError}
        <p class="pomodoro__error" role="alert">{formError}</p>
      {/if}

      <div class="pomodoro__settings-actions">
        <button
          type="button"
          class="pomodoro__action"
          onclick={() => {
            settingsOpen = false;
            formError = null;
          }}
        >
          {t.common.cancel}
        </button>
        <button type="submit" class="pomodoro__action pomodoro__action--primary">{t.pomodoro.apply}</button>
      </div>
    </form>
  {/if}
  {/if}
</section>

<style>
  .pomodoro {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    box-shadow: var(--shadow-sm);
  }

  .pomodoro--collapsed {
    gap: 0;
    padding: 8px;
  }

  .pomodoro__compact {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .pomodoro__compact-main {
    flex: 1 1 auto;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    padding: 3px 6px;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-secondary);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .pomodoro__compact-main:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .pomodoro__compact-icon {
    display: inline-flex;
    flex: 0 0 auto;
    color: var(--pomodoro);
  }

  .pomodoro__compact-time {
    flex: 0 0 auto;
    color: var(--text-primary);
    font-family: var(--font-mono);
    font-size: 0.82rem;
    font-weight: 620;
    font-variant-numeric: tabular-nums;
  }

  .pomodoro__compact-mode {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    color: var(--text-muted);
    font-size: 0.68rem;
    font-weight: 560;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pomodoro__compact-chevron {
    display: inline-flex;
    flex: 0 0 auto;
    color: var(--text-muted);
    transform: rotate(180deg);
  }

  .pomodoro__control--compact {
    flex: 0 0 auto;
    width: 28px;
    height: 28px;
  }

  .pomodoro__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .pomodoro__title {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: 0.72rem;
    font-weight: 650;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-secondary);
  }

  .pomodoro__dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--pomodoro);
    box-shadow: 0 0 0 3px var(--pomodoro-soft);
  }

  .pomodoro__dot--running {
    animation: pomodoro-pulse 1.8s ease-in-out infinite;
  }

  .pomodoro__header-actions {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .pomodoro__mode {
    padding: 2px 7px;
    border-radius: var(--radius-pill);
    background: var(--pomodoro-soft);
    color: var(--pomodoro);
    font-size: 0.68rem;
    font-weight: 560;
    white-space: nowrap;
  }

  .pomodoro__icon-button {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }

  .pomodoro__icon-button:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .pomodoro__main {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .pomodoro__time {
    font-family: var(--font-mono);
    font-size: 1.7rem;
    font-weight: 600;
    line-height: 1;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
    color: var(--text-primary);
  }

  .pomodoro__controls {
    display: flex;
    gap: 6px;
  }

  .pomodoro__control {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border-radius: 50%;
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    color: var(--text-secondary);
    cursor: pointer;
    transition:
      border-color var(--transition-fast),
      background var(--transition-fast),
      color var(--transition-fast);
  }

  .pomodoro__control:hover {
    border-color: var(--border-accent);
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .pomodoro__control--primary {
    border-color: var(--pomodoro);
    background: var(--pomodoro-soft);
    color: var(--pomodoro);
  }

  .pomodoro__control--primary:hover {
    border-color: var(--pomodoro);
    background: var(--pomodoro-soft);
    color: var(--pomodoro);
  }

  .pomodoro__modes {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 3px;
    padding: 3px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
  }

  .pomodoro__mode-button {
    min-height: 25px;
    padding: 3px 4px;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-muted);
    font-size: 0.68rem;
    font-weight: 560;
    cursor: pointer;
    transition:
      background var(--transition-fast),
      color var(--transition-fast);
  }

  .pomodoro__mode-button:hover {
    background: var(--bg-hover);
    color: var(--text-secondary);
  }

  .pomodoro__mode-button--active {
    background: var(--pomodoro-soft);
    color: var(--pomodoro);
    font-weight: 620;
  }

  .pomodoro__task {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    padding-top: 9px;
    border-top: 1px solid var(--border-subtle);
    color: var(--text-muted);
    font-size: 0.73rem;
  }

  .pomodoro__task-label {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pomodoro__task-clear {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }

  .pomodoro__task-clear:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .pomodoro__settings {
    display: flex;
    flex-direction: column;
    gap: 9px;
    padding-top: 10px;
    border-top: 1px solid var(--border-subtle);
  }

  .pomodoro__settings-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .pomodoro__field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    color: var(--text-muted);
    font-size: 0.65rem;
    font-weight: 560;
  }

  .pomodoro__input {
    box-sizing: border-box;
    width: 100%;
    height: 28px;
    padding: 0 7px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    color: var(--text-primary);
    font-family: var(--font-mono);
    font-size: 0.74rem;
    font-variant-numeric: tabular-nums;
  }

  .pomodoro__input:focus {
    outline: 2px solid var(--focus-ring);
    outline-offset: 0;
  }

  .pomodoro__hint {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.66rem;
    line-height: 1.4;
  }

  .pomodoro__error {
    margin: 0;
    color: var(--danger);
    font-size: 0.68rem;
    line-height: 1.4;
  }

  .pomodoro__settings-actions {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
  }

  .pomodoro__action {
    min-height: 26px;
    padding: 3px 9px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 0.69rem;
    font-weight: 600;
    cursor: pointer;
  }

  .pomodoro__action:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .pomodoro__action--primary {
    border-color: var(--pomodoro);
    background: var(--pomodoro-soft);
    color: var(--pomodoro);
  }

  .pomodoro__compact-main:focus-visible,
  .pomodoro__icon-button:focus-visible,
  .pomodoro__control:focus-visible,
  .pomodoro__mode-button:focus-visible,
  .pomodoro__task-clear:focus-visible,
  .pomodoro__action:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  @keyframes pomodoro-pulse {
    0%,
    100% {
      box-shadow: 0 0 0 3px var(--pomodoro-soft);
    }
    50% {
      box-shadow: 0 0 0 5px var(--pomodoro-soft);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .pomodoro__dot--running {
      animation: none;
    }
  }
</style>
