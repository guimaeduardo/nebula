<script lang="ts">
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  const session = getWorkspaceController().session;
</script>

{#if session.activeView === 'file' && session.returnToCalendar !== null}
  <button
    type="button"
    class="return-button"
    title={`Voltar ao calendário · ${session.returnToCalendar.dateKey}`}
    aria-label={`Voltar ao calendário · ${session.returnToCalendar.dateKey}`}
    onclick={() => session.openCalendar()}
  >
    <span class="return-button__arrow" aria-hidden="true">←</span>
    <span>Calendário</span>
  </button>
{/if}

<style>
  .return-button {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 28px;
    padding: 0 9px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 0.7rem;
    font-weight: 600;
    white-space: nowrap;
    transition:
      border-color var(--transition-fast),
      background var(--transition-fast),
      color var(--transition-fast);
  }

  .return-button:hover {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  .return-button__arrow {
    font-size: 0.78rem;
    line-height: 1;
  }
</style>
