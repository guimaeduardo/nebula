<script lang="ts">
  import {
    POMODORO_LIMITS,
    type PomodoroMode,
    type PomodoroPreferences
  } from '@nebula/shared';
  import Icon from '#lib/components/Icon.svelte';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  interface ModeOption {
    id: PomodoroMode;
    label: string;
    shortLabel: string;
  }

  const modes: readonly ModeOption[] = [
    { id: 'focus', label: 'Foco', shortLabel: 'Foco' },
    { id: 'shortBreak', label: 'Pausa curta', shortLabel: 'Curta' },
    { id: 'longBreak', label: 'Pausa longa', shortLabel: 'Longa' }
  ];

  const pomodoro = getWorkspaceController().pomodoro;

  const modeLabel = $derived(modes.find((item) => item.id === pomodoro.mode)?.label ?? 'Foco');
  const timeLabel = $derived(pomodoro.formattedRemaining);
  const running = $derived(pomodoro.status === 'running');
  const paused = $derived(pomodoro.status === 'paused');
  const primaryLabel = $derived(
    running ? 'Pausar Pomodoro' : paused ? 'Retomar Pomodoro' : 'Iniciar Pomodoro'
  );

  let settingsOpen = $state(false);
  let formError = $state<string | null>(null);
  let draft = $state({
    focusMinutes: '25',
    shortBreakMinutes: '5',
    longBreakMinutes: '15',
    longBreakEvery: '4'
  });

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
      formError =
        'Use números inteiros: foco 1–180, pausas 1–120 e pausa longa a cada 1–12 focos.';
      return;
    }

    const next: PomodoroPreferences = {
      focusMinutes,
      shortBreakMinutes,
      longBreakMinutes,
      longBreakEvery
    };
    if (!pomodoro.updatePreferences(next)) {
      formError = 'Não foi possível aplicar estas durações.';
      return;
    }
    formError = null;
    settingsOpen = false;
  }
</script>

<section class="pomodoro" aria-label="Pomodoro">
  <div class="pomodoro__header">
    <span class="pomodoro__title">
      <span class="pomodoro__dot" class:pomodoro__dot--running={running} aria-hidden="true"></span>
      Pomodoro
    </span>
    <div class="pomodoro__header-actions">
      <span class="pomodoro__mode">{modeLabel}</span>
      <button
        type="button"
        class="pomodoro__icon-button"
        aria-expanded={settingsOpen}
        aria-controls="pomodoro-settings"
        aria-label="Configurar durações do Pomodoro"
        title="Configurar durações"
        onclick={toggleSettings}
      >
        <Icon name="sliders" size={14} />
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
        aria-label="Reiniciar ciclo actual"
        title="Reiniciar ciclo actual"
        onclick={() => pomodoro.reset()}
      >
        <Icon name="rotate-ccw" size={14} />
      </button>
    </div>
  </div>

  <div class="pomodoro__modes" role="group" aria-label="Ciclo do Pomodoro">
    {#each modes as item (item.id)}
      <button
        type="button"
        class="pomodoro__mode-button"
        class:pomodoro__mode-button--active={pomodoro.mode === item.id}
        aria-pressed={pomodoro.mode === item.id}
        aria-label={`${item.label} — selecionar e reiniciar o temporizador`}
        title={`${item.label} — selecionar e reiniciar o temporizador`}
        onclick={() => pomodoro.selectMode(item.id)}
      >
        {item.shortLabel}
      </button>
    {/each}
  </div>

  <div class="pomodoro__task">
    <Icon name="link" size={13} />
    <span class="pomodoro__task-label" title={pomodoro.task?.label ?? 'Sem tarefa vinculada'}>
      {pomodoro.task?.label ?? 'Sem tarefa vinculada'}
    </span>
    {#if pomodoro.task}
      <button
        type="button"
        class="pomodoro__task-clear"
        aria-label="Desvincular tarefa do Pomodoro"
        title="Desvincular tarefa"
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
          <span>Foco (min)</span>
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
          <span>Pausa curta (min)</span>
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
          <span>Pausa longa (min)</span>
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
          <span>Longa a cada (focos)</span>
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

      <p class="pomodoro__hint">
        Um ciclo em andamento mantém o tempo actual; as novas durações valem no próximo ciclo.
      </p>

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
          Cancelar
        </button>
        <button type="submit" class="pomodoro__action pomodoro__action--primary">Aplicar</button>
      </div>
    </form>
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
