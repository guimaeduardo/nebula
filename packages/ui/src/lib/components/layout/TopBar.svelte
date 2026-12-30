<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import NebulaLogo from '#lib/components/NebulaLogo.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import ProjectSwitcher from '#lib/components/projects/ProjectSwitcher.svelte';
  import ThemeSelector from '#lib/components/ThemeSelector.svelte';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import { isTauriRuntime } from '#lib/storage/DesktopAdapter.ts';

  interface Props {
    leftOpen: boolean;
    rightOpen: boolean;
    onToggleLeft: () => void;
    onToggleRight: () => void;
    onOpenSearch: () => void;
    onOpenBackup: () => void;
    onOpenSettings: () => void;
    onOpenSync: () => void;
  }

  let {
    leftOpen,
    rightOpen,
    onToggleLeft,
    onToggleRight,
    onOpenSearch,
    onOpenBackup,
    onOpenSettings,
    onOpenSync
  }: Props = $props();

  const workspace = getWorkspaceController();
  const t = $derived(i18n.catalog);
  const selected = $derived(workspace.session.selectedFile);
  const calendarOpen = $derived(workspace.session.activeView === 'calendar');
  const graphOpen = $derived(workspace.session.activeView === 'graph');

  const title = $derived(
    graphOpen
      ? t.starMap.title
      : calendarOpen
        ? t.topBar.calendar
        : (selected?.title ??
          workspace.activeProject?.manifest.name ??
          (workspace.phase === 'onboarding'
            ? t.topBar.firstAccess
            : workspace.phase === 'picker'
              ? t.sector.select
              : t.topBar.home))
  );

  const titleIcon = $derived(
    graphOpen
      ? 'graph'
      : calendarOpen
        ? 'calendar'
        : selected?.kind === 'note'
          ? 'note'
          : selected?.kind === 'kanban'
            ? 'kanban'
            : selected?.kind === 'board'
              ? 'board'
              : 'home'
  );

  const calendarAvailable = $derived(
    workspace.phase === 'ready' && workspace.session.status === 'ready'
  );

  const graphAvailable = $derived(calendarAvailable);

  const searchAvailable = $derived(
    workspace.phase === 'ready' || workspace.phase === 'picker'
  );

  const backupAvailable = $derived(
    workspace.phase === 'ready' ||
      workspace.phase === 'picker' ||
      workspace.phase === 'onboarding'
  );

  const syncAvailable = $derived(isTauriRuntime() && backupAvailable);
  const settingsAvailable = $derived(!isTauriRuntime() && backupAvailable);

  const showThemeSelector = $derived(
    workspace.phase === 'ready' || workspace.phase === 'picker'
  );
</script>

<header class="topbar">
  <div class="topbar__group">
    <button
      type="button"
      class="icon-button"
      onclick={onToggleLeft}
      aria-controls="left-sidebar"
      aria-expanded={leftOpen}
      aria-label={leftOpen ? t.topBar.collapseLeft : t.topBar.expandLeft}
      title={leftOpen ? t.topBar.collapseLeft : t.topBar.expandLeft}
    >
      <Icon name={leftOpen ? 'panel-left-close' : 'panel-left-open'} />
    </button>

    <div class="brand">
      <NebulaLogo />
    </div>

    <span class="topbar__divider" aria-hidden="true"></span>

    <ProjectSwitcher />
  </div>

  <div class="topbar__title">
    <span class="current-tab" title={title}>
      <span class="current-tab__icon"><Icon name={titleIcon} size={15} /></span>
      <span class="current-tab__label">{title}</span>
    </span>
  </div>

  <div class="topbar__group topbar__group--end">
    <button
      type="button"
      class="search-trigger"
      disabled={!searchAvailable || workspace.busy}
      title={t.topBar.searchTitle}
      aria-label={t.topBar.searchTitle}
      onclick={onOpenSearch}
    >
      <Icon name="search" size={16} />
      <span class="search-trigger__label">{t.topBar.search}</span>
      <kbd class="search-trigger__kbd">Ctrl K</kbd>
    </button>

    <button
      type="button"
      class="icon-button"
      disabled={!backupAvailable || workspace.busy}
      title={t.backup.title}
      aria-label={t.backup.title}
      onclick={onOpenBackup}
    >
      <Icon name="archive" />
    </button>

    {#if syncAvailable}
      <button
        type="button"
        class="icon-button"
        disabled={workspace.busy}
        title={t.nativeSync.topbarTitle}
        aria-label={t.nativeSync.topbarTitle}
        onclick={onOpenSync}
      >
        <Icon name="refresh" />
      </button>
    {/if}

    {#if settingsAvailable}
      <button
        type="button"
        class="icon-button"
        title={t.settings.open}
        aria-label={t.settings.open}
        onclick={onOpenSettings}
      >
        <Icon name="sliders" />
      </button>
    {/if}

    <div class="topbar__tools">
      <button
        type="button"
        class="icon-button"
        class:icon-button--active={graphOpen}
        disabled={!graphAvailable}
        aria-pressed={graphOpen}
        title={graphOpen ? t.topBar.backToFile : t.starMap.open}
        aria-label={graphOpen ? t.topBar.backToFile : t.starMap.open}
        onclick={() => workspace.session.toggleGraph()}
      >
        <Icon name="graph" />
      </button>
      <button
        type="button"
        class="icon-button"
        class:icon-button--active={calendarOpen}
        disabled={!calendarAvailable}
        aria-pressed={calendarOpen}
        title={calendarOpen ? t.topBar.backToFile : t.topBar.openCalendar}
        aria-label={calendarOpen ? t.topBar.backToFile : t.topBar.openCalendar}
        onclick={() => workspace.session.toggleCalendar()}
      >
        <Icon name="calendar" />
      </button>
    </div>

    {#if showThemeSelector}
      <ThemeSelector />
    {/if}

    <button
      type="button"
      class="icon-button"
      onclick={onToggleRight}
      aria-controls="right-sidebar"
      aria-expanded={rightOpen}
      aria-label={rightOpen ? t.topBar.collapseRight : t.topBar.expandRight}
      title={rightOpen ? t.topBar.collapseRight : t.topBar.expandRight}
    >
      <Icon name={rightOpen ? 'panel-right-close' : 'panel-right-open'} />
    </button>
  </div>
</header>

<style>
  .topbar {
    position: relative;
    z-index: 50;
    flex: 0 0 auto;
    height: var(--topbar-height);
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 12px;
    background: var(--bg-sidebar);
    border-bottom: 1px solid var(--border-subtle);
    user-select: none;
  }

  .topbar__group {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .topbar__group--end {
    gap: 8px;
  }

  .brand {
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .topbar__divider {
    width: 1px;
    height: 22px;
    margin: 0 4px;
    background: var(--border-subtle);
  }

  .topbar__title {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    justify-content: center;
    padding: 0 6px;
  }

  .current-tab {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    max-width: 100%;
    height: 32px;
    padding: 0 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-hover);
    color: var(--text-primary);
    font-size: 0.82rem;
    font-weight: 560;
  }

  .current-tab__icon {
    display: inline-flex;
    color: var(--accent);
  }

  .current-tab__label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .search-trigger {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 8px;
    min-width: 148px;
    height: 34px;
    padding: 0 8px 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-muted);
    font-size: 0.82rem;
  }

  .search-trigger:disabled {
    opacity: 1;
  }

  .search-trigger__label {
    flex: 1 1 auto;
    text-align: left;
    color: var(--text-muted);
  }

  .search-trigger__kbd {
    padding: 4px 6px;
    border-radius: 5px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-sidebar);
    color: var(--text-muted);
    font-family: var(--font-sans);
    font-size: 0.68rem;
    line-height: 1;
    white-space: nowrap;
  }

  .topbar__tools {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .icon-button--active {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  @media (max-width: 1180px) {
    .search-trigger {
      min-width: 0;
    }

    .search-trigger__label {
      display: none;
    }
  }

  @media (max-width: 1020px) {
    .search-trigger__kbd {
      display: none;
    }
  }

  @media (max-width: 880px) {
    .topbar {
      gap: 6px;
      padding: 0 8px;
    }

    .topbar__divider {
      display: none;
    }
  }

  @media (max-width: 620px) {
    .topbar__title,
    .topbar__tools {
      display: none;
    }

    .topbar__group--end {
      margin-left: auto;
    }

    .search-trigger {
      min-width: 34px;
      width: 34px;
      padding: 0;
      justify-content: center;
    }
  }

  @media (max-width: 420px) {
    .brand {
      display: none;
    }
  }
</style>
