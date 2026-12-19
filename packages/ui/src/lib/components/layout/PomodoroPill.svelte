<script lang="ts">
  import type { PomodoroMode } from '@nebula/shared';
  import Icon from '#lib/components/Icon.svelte';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  interface Props {
    onExpand: () => void;
  }

  let { onExpand }: Props = $props();

  const MODE_LABELS: Record<PomodoroMode, string> = {
    focus: 'Foco',
    shortBreak: 'Pausa curta',
    longBreak: 'Pausa longa'
  };

  const pomodoro = getWorkspaceController().pomodoro;

  const modeLabel = $derived(MODE_LABELS[pomodoro.mode]);
  const timeLabel = $derived(pomodoro.formattedRemaining);
  const running = $derived(pomodoro.status === 'running');
  const toggleLabel = $derived(
    running ? 'Pausar Pomodoro' : pomodoro.status === 'paused' ? 'Retomar Pomodoro' : 'Iniciar Pomodoro'
  );
  const taskDescription = $derived(
    pomodoro.task ? `Tarefa: ${pomodoro.task.label}` : 'Sem tarefa vinculada'
  );
  const openLabel = $derived(
    `Pomodoro ${modeLabel}: ${timeLabel}. ${taskDescription}. Abrir na barra lateral.`
  );
</script>

<div
  class="pomodoro-pill"
  class:pomodoro-pill--running={running}
  role="group"
  aria-label={`Pomodoro: ${modeLabel}, ${timeLabel}`}
>
  <button
    type="button"
    class="pomodoro-pill__display"
    aria-label={openLabel}
    title="Abrir Pomodoro na barra lateral"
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

  .pomodoro-pill__display:focus-visible,
  .pomodoro-pill__toggle:focus-visible {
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
