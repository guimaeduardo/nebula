<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
</script>

<div
  class="pomodoro-pill"
  role="group"
  aria-label="Pomodoro: 25 minutos, sem tarefa vinculada (disponível em breve)"
  title="Pomodoro — disponível em breve"
>
  <span class="pomodoro-pill__dot" aria-hidden="true"></span>
  <span class="pomodoro-pill__icon" aria-hidden="true"><Icon name="timer" size={15} /></span>
  <span class="pomodoro-pill__time" aria-hidden="true">25:00</span>
  <span class="pomodoro-pill__label" aria-hidden="true">Foco</span>
</div>

<style>
  .pomodoro-pill {
    position: fixed;
    left: 16px;
    bottom: 16px;
    z-index: 20;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px 8px 10px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
    color: var(--text-primary);
    box-shadow: var(--shadow-pill);
    font-size: 0.78rem;
    user-select: none;
  }

  .pomodoro-pill__dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--pomodoro);
    box-shadow: 0 0 0 3px var(--pomodoro-soft);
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
