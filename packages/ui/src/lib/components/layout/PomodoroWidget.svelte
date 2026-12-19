<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
</script>

<section class="pomodoro" aria-label="Pomodoro (disponível em breve)">
  <div class="pomodoro__header">
    <span class="pomodoro__title">
      <span class="pomodoro__dot" aria-hidden="true"></span>
      Pomodoro
    </span>
    <span class="pomodoro__mode">Foco</span>
  </div>

  <div class="pomodoro__main">
    <span class="pomodoro__time">25:00</span>
    <div class="pomodoro__controls">
      <button
        type="button"
        class="pomodoro__control"
        disabled
        aria-label="Iniciar Pomodoro (disponível em breve)"
        title="Iniciar — disponível em breve"
      >
        <Icon name="play" size={14} />
      </button>
      <button
        type="button"
        class="pomodoro__control"
        disabled
        aria-label="Pausar Pomodoro (disponível em breve)"
        title="Pausar — disponível em breve"
      >
        <Icon name="pause" size={14} />
      </button>
    </div>
  </div>

  <div class="pomodoro__task">
    <Icon name="link" size={13} />
    <span>Sem tarefa vinculada</span>
  </div>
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

  .pomodoro__mode {
    padding: 2px 7px;
    border-radius: var(--radius-pill);
    background: var(--pomodoro-soft);
    color: var(--pomodoro);
    font-size: 0.68rem;
    font-weight: 560;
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
  }

  .pomodoro__control:disabled {
    opacity: 0.68;
  }

  .pomodoro__control:first-child {
    border-color: var(--pomodoro);
    background: var(--pomodoro-soft);
    color: var(--pomodoro);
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

  .pomodoro__task span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
