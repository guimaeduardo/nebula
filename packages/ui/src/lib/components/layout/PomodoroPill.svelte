<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  interface Props {
    onExpand: () => void;
  }

  let { onExpand }: Props = $props();

  const workspace = getWorkspaceController();
  const pomodoro = workspace.pomodoro;
  const t = $derived(i18n.catalog);
  const collapsed = $derived(workspace.settings.pomodoroCollapsed);

  const modeLabel = $derived(t.pomodoro.modes[pomodoro.mode]);
  const timeLabel = $derived(pomodoro.formattedRemaining);
  const running = $derived(pomodoro.status === 'running');
  const toggleLabel = $derived(
    running ? t.pomodoro.pause : pomodoro.status === 'paused' ? t.pomodoro.resume : t.pomodoro.start
  );
  const taskDescription = $derived(
    pomodoro.task ? t.pomodoro.pillTask(pomodoro.task.label) : t.pomodoro.noTask
  );
  const openLabel = $derived(
    t.pomodoro.pillOpenAria(modeLabel, timeLabel, taskDescription)
  );

  function expandCollapsed(): void {
    workspace.setPomodoroCollapsed(false);
    onExpand();
  }
</script>

<div
  class="pomodoro-pill"
  class:pomodoro-pill--running={running}
  class:pomodoro-pill--collapsed={collapsed}
  role="group"
  aria-label={t.pomodoro.pillGroupAria(modeLabel, timeLabel)}
>
  {#if collapsed}
    <button
      type="button"
      class="pomodoro-pill__display"
      aria-expanded="false"
      aria-label={t.pomodoro.pillExpandAria(modeLabel, timeLabel)}
      title={t.pomodoro.expandTitle}
      onclick={expandCollapsed}
    >
      <span class="pomodoro-pill__dot" aria-hidden="true"></span>
      <span class="pomodoro-pill__icon" aria-hidden="true"><Icon name="timer" size={15} /></span>
      <span class="pomodoro-pill__time" aria-hidden="true">{timeLabel}</span>
      <span class="pomodoro-pill__chevron" aria-hidden="true">
        <Icon name="chevron-down" size={13} />
      </span>
    </button>
  {:else}
    <button
      type="button"
      class="pomodoro-pill__display"
      aria-expanded="true"
      aria-label={openLabel}
      title={t.pomodoro.pillOpenTitle}
      onclick={onExpand}
    >
      <span class="pomodoro-pill__dot" aria-hidden="true"></span>
      <span class="pomodoro-pill__icon" aria-hidden="true"><Icon name="timer" size={15} /></span>
      <span class="pomodoro-pill__time" aria-hidden="true">{timeLabel}</span>
      <span class="pomodoro-pill__label" aria-hidden="true">{modeLabel}</span>
    </button>

    <button
      type="button"
      class="pomodoro-pill__toggle"
      aria-label={toggleLabel}
      title={toggleLabel}
      onclick={() => pomodoro.toggle()}
    >
      <Icon name={running ? 'pause' : 'play'} size={13} />
    </button>

    <button
      type="button"
      class="pomodoro-pill__collapse"
      aria-label={t.pomodoro.collapseAria}
      title={t.pomodoro.collapseTitle}
      onclick={() => workspace.setPomodoroCollapsed(true)}
    >
      <Icon name="chevron-down" size={13} />
    </button>
  {/if}
</div>

<style>
  .pomodoro-pill {
    position: fixed;
    left: 16px;
    bottom: 16px;
    z-index: 20;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 5px 6px 5px 5px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
    color: var(--text-primary);
    box-shadow: var(--shadow-pill);
    font-size: 0.78rem;
    user-select: none;
  }

  .pomodoro-pill__display {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 3px 5px;
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    text-align: left;
  }

  .pomodoro-pill__display:hover {
    background: var(--bg-hover);
  }

  .pomodoro-pill__dot {
    flex: 0 0 auto;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--pomodoro);
    box-shadow: 0 0 0 3px var(--pomodoro-soft);
  }

  .pomodoro-pill--running .pomodoro-pill__dot {
    animation: pomodoro-pill-pulse 1.8s ease-in-out infinite;
  }

  .pomodoro-pill__icon {
    display: inline-flex;
    color: var(--pomodoro);
  }

  .pomodoro-pill__time {
    font-family: var(--font-mono);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.01em;
  }

  .pomodoro-pill__label {
    padding-left: 8px;
    border-left: 1px solid var(--border-subtle);
    color: var(--text-muted);
    font-size: 0.68rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    white-space: nowrap;
  }

  .pomodoro-pill__toggle {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border-radius: 50%;
    border: 1px solid var(--pomodoro);
    background: var(--pomodoro-soft);
    color: var(--pomodoro);
    cursor: pointer;
  }

  .pomodoro-pill__toggle:hover {
    filter: brightness(1.08);
  }

  .pomodoro-pill__collapse {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }

  .pomodoro-pill__collapse:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .pomodoro-pill--collapsed {
    padding: 4px;
  }

  .pomodoro-pill__chevron {
    display: inline-flex;
    color: var(--text-muted);
    transform: rotate(180deg);
  }

  .pomodoro-pill__display:focus-visible,
  .pomodoro-pill__toggle:focus-visible,
  .pomodoro-pill__collapse:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  @keyframes pomodoro-pill-pulse {
    0%,
    100% {
      box-shadow: 0 0 0 3px var(--pomodoro-soft);
    }
    50% {
      box-shadow: 0 0 0 5px var(--pomodoro-soft);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .pomodoro-pill--running .pomodoro-pill__dot {
      animation: none;
    }
  }

  @media (max-width: 480px) {
    .pomodoro-pill {
      left: 12px;
      bottom: 12px;
    }

    .pomodoro-pill__label {
      display: none;
    }
  }
</style>
