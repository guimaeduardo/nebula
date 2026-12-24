<script lang="ts">
  import type { ProjectFileKind } from '@nebula/shared';
  import FileTree from '#lib/components/files/FileTree.svelte';
  import TagList from '#lib/components/files/TagList.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import PomodoroWidget from './PomodoroWidget.svelte';

  interface Props {
    onCollapse: () => void;
  }

  let { onCollapse }: Props = $props();

  const workspace = getWorkspaceController();
  const session = workspace.session;
  const t = $derived(i18n.catalog);

  const quickActions: ReadonlyArray<{
    kind: ProjectFileKind;
    icon: 'note' | 'kanban' | 'board';
    folder: string;
  }> = [
    { kind: 'note', icon: 'note', folder: 'notas/' },
    { kind: 'kanban', icon: 'kanban', folder: 'boards/' },
    { kind: 'board', icon: 'board', folder: 'boards/' }
  ];

  const ready = $derived(session.status === 'ready');
  const actionsBlocked = $derived(
    !ready ||
      session.creatingKind !== null ||
      session.noteActionBusy !== null ||
      session.fileOperationBusy !== null ||
      workspace.busy
  );
  let fileTree = $state<{ beginCreate: (kind: ProjectFileKind) => void } | null>(null);

  function create(kind: ProjectFileKind): void {
    fileTree?.beginCreate(kind);
  }
</script>

<aside id="left-sidebar" class="sidebar sidebar--left" aria-label={t.leftSidebar.navLabel}>
  <div class="sidebar__scroll">
    <div class="sidebar__topline">
      <span class="sidebar__eyebrow" title={workspace.activeProject?.slug}>
        {workspace.activeProject?.manifest.name ?? t.leftSidebar.workspaceFallback}
      </span>
      <button
        type="button"
        class="icon-button icon-button--small"
        onclick={onCollapse}
        aria-label={t.topBar.collapseLeft}
        title={t.topBar.collapseLeft}
      >
        <Icon name="panel-left-close" size={16} />
      </button>
    </div>

    <section class="sidebar__section" aria-labelledby="quick-actions-title">
      <div class="sidebar__section-header">
        <h2 id="quick-actions-title" class="sidebar__section-title">{t.leftSidebar.create}</h2>
      </div>

      <div class="quick-actions">
        {#each quickActions as action (action.kind)}
          <button
            type="button"
            class="quick-action"
            disabled={actionsBlocked}
            aria-busy={session.creatingKind === action.kind}
            title={t.leftSidebar.createIn(t.leftSidebar.quickActions[action.kind], action.folder)}
            onclick={() => create(action.kind)}
          >
            <span class="quick-action__icon"><Icon name={action.icon} size={18} /></span>
            <span class="quick-action__label">
              {session.creatingKind === action.kind
                ? t.common.creating
                : t.leftSidebar.quickActions[action.kind]}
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
            aria-label={t.common.closeNotice}
            title={t.common.closeNotice}
            onclick={() => session.clearActionError()}
          >
            <Icon name="x" size={13} />
          </button>
        </div>
      {/if}
    </section>

    <section class="sidebar__section sidebar__section--grow" aria-labelledby="project-files-title">
      <div class="sidebar__section-header">
        <h2 id="project-files-title" class="sidebar__section-title">{t.leftSidebar.filesTitle}</h2>
        <button
          type="button"
          class="icon-button icon-button--small"
          disabled={session.status === 'loading' || session.creatingKind !== null}
          aria-label={t.leftSidebar.refreshFiles}
          title={t.leftSidebar.refreshFiles}
          onclick={() => void session.refresh()}
        >
          <Icon name="refresh" size={14} />
        </button>
      </div>

      {#if session.status === 'loading'}
        <div class="empty-panel">
          <span class="empty-panel__icon"><Icon name="refresh" size={18} /></span>
          <p class="empty-panel__title">{t.leftSidebar.loadingFiles}</p>
          <p class="empty-panel__text">{t.leftSidebar.loadingFilesHint}</p>
        </div>
      {:else if session.status === 'error'}
        <div class="empty-panel" role="alert">
          <span class="empty-panel__icon empty-panel__icon--error">
            <Icon name="warning" size={18} />
          </span>
          <p class="empty-panel__title">{t.leftSidebar.loadErrorTitle}</p>
          <p class="empty-panel__text">{session.error ?? t.leftSidebar.loadErrorFallback}</p>
          <button type="button" class="retry-button" onclick={() => void session.refresh()}>
            {t.common.tryAgain}
          </button>
        </div>
      {:else}
        <FileTree bind:this={fileTree} />
      {/if}
    </section>

    <section class="sidebar__section" aria-labelledby="project-tags-title">
      <div class="sidebar__section-header">
        <h2 id="project-tags-title" class="sidebar__section-title">{t.leftSidebar.tags}</h2>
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
