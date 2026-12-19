<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import PomodoroWidget from './PomodoroWidget.svelte';

  interface Props {
    onCollapse: () => void;
  }

  let { onCollapse }: Props = $props();

  const quickActions = [
    { label: 'Nota', icon: 'note', description: 'Criar nota — disponível em breve' },
    { label: 'Kanban', icon: 'kanban', description: 'Criar Kanban — disponível em breve' },
    { label: 'Board', icon: 'board', description: 'Criar Board — disponível em breve' }
  ] as const;
</script>

<aside id="left-sidebar" class="sidebar sidebar--left" aria-label="Navegação do workspace">
  <div class="sidebar__scroll">
    <div class="sidebar__topline">
      <span class="sidebar__eyebrow">Workspace</span>
      <button
        type="button"
        class="icon-button icon-button--small"
        onclick={onCollapse}
        aria-label="Colapsar barra esquerda"
        title="Colapsar barra esquerda"
      >
        <Icon name="panel-left-close" size={16} />
      </button>
    </div>

    <section class="sidebar__section" aria-labelledby="quick-actions-title">
      <div class="sidebar__section-header">
        <h2 id="quick-actions-title" class="sidebar__section-title">Criar</h2>
        <span class="sidebar__section-note">em breve</span>
      </div>

      <div class="quick-actions">
        {#each quickActions as action (action.label)}
          <button
            type="button"
            class="quick-action"
            disabled
            title={action.description}
            aria-label={action.description}
          >
            <span class="quick-action__icon"><Icon name={action.icon} size={18} /></span>
            <span class="quick-action__label">{action.label}</span>
            <span class="quick-action__plus" aria-hidden="true"><Icon name="plus" size={11} /></span>
          </button>
        {/each}
      </div>
    </section>

    <section class="sidebar__section sidebar__section--grow" aria-labelledby="project-files-title">
      <div class="sidebar__section-header">
        <h2 id="project-files-title" class="sidebar__section-title">Arquivos e tags</h2>
      </div>

      <div class="empty-panel">
        <span class="empty-panel__icon"><Icon name="folder" size={19} /></span>
        <p class="empty-panel__title">Nenhum projeto aberto</p>
        <p class="empty-panel__text">
          Quando um projeto estiver ativo, a árvore de notas, boards e tags aparece aqui.
        </p>
      </div>
    </section>
  </div>

  <div class="sidebar__footer">
    <PomodoroWidget />
  </div>
</aside>

<style>
  .sidebar {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
    background: var(--bg-sidebar);
    color: var(--text-primary);
  }

  .sidebar--left {
    border-right: 1px solid var(--border-subtle);
  }

  .sidebar__scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 20px;
    padding: 12px 14px 18px;
  }

  .sidebar__topline {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 28px;
    padding: 0 2px;
  }

  .sidebar__eyebrow {
    font-size: 0.69rem;
    font-weight: 650;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .sidebar__section {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .sidebar__section--grow {
    flex: 1 1 auto;
  }

  .sidebar__section-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 0 2px;
  }

  .sidebar__section-title {
    margin: 0;
    font-size: 0.77rem;
    font-weight: 620;
    letter-spacing: 0.01em;
    color: var(--text-secondary);
  }

  .sidebar__section-note {
    padding: 2px 6px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-muted);
    font-size: 0.66rem;
    font-weight: 560;
  }

  .quick-actions {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }

  .quick-action {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-height: 72px;
    padding: 10px 6px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    color: var(--text-secondary);
    font-size: 0.75rem;
    font-weight: 560;
  }

  .quick-action:disabled {
    opacity: 0.72;
  }

  .quick-action__icon {
    display: inline-flex;
    color: var(--accent);
  }

  .quick-action__label {
    line-height: 1;
  }

  .quick-action__plus {
    position: absolute;
    top: 7px;
    right: 7px;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-muted);
  }

  .empty-panel {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    padding: 14px;
    border-radius: var(--radius-md);
    border: 1px dashed var(--border-strong);
  }

  .empty-panel__icon {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    margin-bottom: 6px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-muted);
  }

  .empty-panel__title {
    margin: 0;
    font-size: 0.8rem;
    font-weight: 620;
    color: var(--text-secondary);
  }

  .empty-panel__text {
    margin: 0;
    font-size: 0.75rem;
    line-height: 1.55;
    color: var(--text-muted);
  }

  .sidebar__footer {
    flex: 0 0 auto;
    padding: 12px 14px 14px;
    border-top: 1px solid var(--border-subtle);
    background: var(--bg-sidebar);
  }
</style>
