<script lang="ts">
  import type { ProjectFileKind } from '@nebula/shared';
  import FileTree from '#lib/components/files/FileTree.svelte';
  import TagList from '#lib/components/files/TagList.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import PomodoroWidget from './PomodoroWidget.svelte';

  interface Props {
    onCollapse: () => void;
  }

  let { onCollapse }: Props = $props();

  const workspace = getWorkspaceController();
  const session = workspace.session;

  const quickActions: ReadonlyArray<{
    kind: ProjectFileKind;
    label: string;
    icon: 'note' | 'kanban' | 'board';
  }> = [
    { kind: 'note', label: 'Nota', icon: 'note' },
    { kind: 'kanban', label: 'Kanban', icon: 'kanban' },
    { kind: 'board', label: 'Board', icon: 'board' }
  ];

  const ready = $derived(session.status === 'ready');
  const actionsBlocked = $derived(!ready || session.creatingKind !== null || workspace.busy);

  async function create(kind: ProjectFileKind): Promise<void> {
    await session.createFile(kind);
  }
</script>

<aside id="left-sidebar" class="sidebar sidebar--left" aria-label="Navegação do workspace">
  <div class="sidebar__scroll">
    <div class="sidebar__topline">
      <span class="sidebar__eyebrow" title={workspace.activeProject?.slug}>
        {workspace.activeProject?.manifest.name ?? 'Workspace'}
      </span>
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
      </div>

      <div class="quick-actions">
        {#each quickActions as action (action.kind)}
          <button
            type="button"
            class="quick-action"
            disabled={actionsBlocked}
            aria-busy={session.creatingKind === action.kind}
            title={`Criar ${action.label.toLowerCase()} em ${action.kind === 'note' ? 'notas/' : 'boards/'}`}
            onclick={() => void create(action.kind)}
          >
            <span class="quick-action__icon"><Icon name={action.icon} size={18} /></span>
            <span class="quick-action__label">
              {session.creatingKind === action.kind ? 'A criar…' : action.label}
            </span>
            <span class="quick-action__plus" aria-hidden="true"><Icon name="plus" size={11} /></span>
          </button>
        {/each}
      </div>

      {#if session.actionError}
        <div class="sidebar-error" role="alert">
          <span>{session.actionError}</span>
          <button
            type="button"
            aria-label="Fechar aviso"
            title="Fechar aviso"
            onclick={() => session.clearActionError()}
          >
            <Icon name="x" size={13} />
          </button>
        </div>
      {/if}
    </section>

    <section class="sidebar__section sidebar__section--grow" aria-labelledby="project-files-title">
      <div class="sidebar__section-header">
        <h2 id="project-files-title" class="sidebar__section-title">Arquivos</h2>
        <button
          type="button"
          class="icon-button icon-button--small"
          disabled={session.status === 'loading' || session.creatingKind !== null}
          aria-label="Actualizar ficheiros do projecto"
          title="Actualizar ficheiros do projecto"
          onclick={() => void session.refresh()}
        >
          <Icon name="refresh" size={14} />
        </button>
      </div>

      {#if session.status === 'loading'}
        <div class="empty-panel">
          <span class="empty-panel__icon"><Icon name="refresh" size={18} /></span>
          <p class="empty-panel__title">A carregar ficheiros…</p>
          <p class="empty-panel__text">A ler notas e boards do projecto.</p>
        </div>
      {:else if session.status === 'error'}
        <div class="empty-panel" role="alert">
          <span class="empty-panel__icon empty-panel__icon--error">
            <Icon name="warning" size={18} />
          </span>
          <p class="empty-panel__title">Erro ao carregar</p>
          <p class="empty-panel__text">{session.error ?? 'Não foi possível ler os ficheiros.'}</p>
          <button type="button" class="retry-button" onclick={() => void session.refresh()}>
            Tentar novamente
          </button>
        </div>
      {:else}
        <FileTree />
      {/if}
    </section>

    <section class="sidebar__section" aria-labelledby="project-tags-title">
      <div class="sidebar__section-header">
        <h2 id="project-tags-title" class="sidebar__section-title">Tags</h2>
      </div>
      <TagList />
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
    gap: 18px;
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
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.69rem;
    font-weight: 650;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .sidebar__section {
    display: flex;
    flex-direction: column;
    gap: 9px;
    min-width: 0;
  }

  .sidebar__section--grow {
    flex: 1 1 auto;
  }

  .sidebar__section-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 26px;
    padding: 0 2px;
  }

  .sidebar__section-title {
    margin: 0;
    font-size: 0.77rem;
    font-weight: 620;
    letter-spacing: 0.01em;
    color: var(--text-secondary);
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
    transition:
      border-color var(--transition-fast),
      background var(--transition-fast);
  }

  .quick-action:hover:not(:disabled) {
    border-color: var(--border-accent);
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .quick-action:disabled {
    opacity: 0.62;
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

  .sidebar-error {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 8px 8px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--danger);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
    color: var(--danger);
    font-size: 0.72rem;
    line-height: 1.45;
  }

  .sidebar-error button {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: inherit;
  }

  .sidebar-error button:hover {
    background: var(--bg-hover);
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

  .empty-panel__icon--error {
    color: var(--warning);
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
    overflow-wrap: anywhere;
  }

  .retry-button {
    margin-top: 8px;
    padding: 5px 10px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
    color: var(--text-secondary);
    font-size: 0.72rem;
    font-weight: 600;
  }

  .retry-button:hover {
    background: var(--bg-hover);
  }

  .sidebar__footer {
    flex: 0 0 auto;
    padding: 12px 14px 14px;
    border-top: 1px solid var(--border-subtle);
    background: var(--bg-sidebar);
  }
</style>
