<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from '#lib/components/Icon.svelte';
  import StatusToast from '#lib/components/common/StatusToast.svelte';
  import SearchDialog from '#lib/components/search/SearchDialog.svelte';
  import WorkspaceBackupDialog from '#lib/components/layout/WorkspaceBackupDialog.svelte';
  import SettingsDialog from '#lib/components/layout/SettingsDialog.svelte';
  import NativeSyncDialog from '#lib/native-sync/NativeSyncDialog.svelte';
  import { layoutState } from '#lib/state/layout.svelte.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import { installDesktopCloseHandler } from '#lib/desktop/lifecycle.ts';
  import CenterStage from './CenterStage.svelte';
  import LeftSidebar from './LeftSidebar.svelte';
  import PomodoroPill from './PomodoroPill.svelte';
  import RightSidebar from './RightSidebar.svelte';
  import TopBar from './TopBar.svelte';

  const NARROW_QUERY = '(max-width: 880px)';

  const workspace = getWorkspaceController();
  const t = $derived(i18n.catalog);
  const pomodoro = workspace.pomodoro;

  let narrow = $state(false);
  let searchOpen = $state(false);
  let backupOpen = $state(false);
  let settingsOpen = $state(false);
  let syncOpen = $state(false);

  const searchAvailable = $derived(
    workspace.phase === 'ready' || workspace.phase === 'picker'
  );
  const leftOpen = $derived(!layoutState.leftCollapsed);
  const rightOpen = $derived(!layoutState.rightCollapsed);
  const anyOpen = $derived(leftOpen || rightOpen);
  const showChrome = $derived(workspace.phase === 'ready');
  const notice = $derived(workspace.notice);
  const statusNotice = $derived(workspace.session.statusNotice);
  const completion = $derived(pomodoro.completion);

  const completionMessage = $derived(
    completion === null
      ? ''
      : completion.completedMode === 'focus'
        ? completion.nextMode === 'longBreak'
          ? t.appShell.focusDoneLong
          : t.appShell.focusDoneShort
        : t.appShell.breakDone
  );

  const completionActionLabel = $derived(
    completion === null
      ? ''
      : completion.nextMode === 'focus'
        ? t.appShell.startFocus
        : completion.nextMode === 'longBreak'
          ? t.appShell.startLongBreak
          : t.appShell.startShortBreak
  );

  $effect(() => {
    if (completion === null) {
      return;
    }
    const timer = setTimeout(() => pomodoro.dismissCompletion(), 8000);
    return () => clearTimeout(timer);
  });

  onMount(() => {
    const mediaQuery = window.matchMedia(NARROW_QUERY);
    const syncViewport = () => {
      const wasNarrow = narrow;
      narrow = mediaQuery.matches;
      // Em telas estreitas as laterais viram overlays; começa com a área
      // central livre e sem duas gavetas empilhadas.
      if (narrow && !wasNarrow) {
        layoutState.leftCollapsed = true;
        layoutState.rightCollapsed = true;
      }
    };
    syncViewport();
    mediaQuery.addEventListener('change', syncViewport);

    const handleKeydown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        event.key.toLowerCase() === 'k'
      ) {
        if (searchAvailable && !backupOpen && !settingsOpen && !syncOpen) {
          event.preventDefault();
          searchOpen = true;
        }
        return;
      }

      if (searchOpen) {
        return;
      }

      if (
        event.key === 'Escape' &&
        narrow &&
        showChrome &&
        (!layoutState.leftCollapsed || !layoutState.rightCollapsed)
      ) {
        layoutState.leftCollapsed = true;
        layoutState.rightCollapsed = true;
      }
    };
    window.addEventListener('keydown', handleKeydown, true);

    const flushDraft = () => {
      void workspace.session.flushPendingSave();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushDraft();
      }
    };
    window.addEventListener('pagehide', flushDraft);
    document.addEventListener('visibilitychange', handleVisibility);

    let disposed = false;
    let unlistenDesktopClose: (() => void) | null = null;
    void installDesktopCloseHandler(() => workspace.flushBeforeClose())
      .then((unlisten) => {
        if (disposed) {
          unlisten();
          return;
        }
        unlistenDesktopClose = unlisten;
      })
      .catch((error: unknown) => {
        console.error('Não foi possível registrar o fechamento seguro do Nebula.', error);
      });

    return () => {
      disposed = true;
      unlistenDesktopClose?.();
      mediaQuery.removeEventListener('change', syncViewport);
      window.removeEventListener('keydown', handleKeydown, true);
      window.removeEventListener('pagehide', flushDraft);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  });

  function toggleLeft(): void {
    const opening = layoutState.leftCollapsed;
    layoutState.leftCollapsed = !opening;
    if (opening && narrow) {
      layoutState.rightCollapsed = true;
    }
  }

  function toggleRight(): void {
    const opening = layoutState.rightCollapsed;
    layoutState.rightCollapsed = !opening;
    if (opening && narrow) {
      layoutState.leftCollapsed = true;
    }
  }

  function expandLeft(): void {
    if (!layoutState.leftCollapsed) {
      return;
    }
    layoutState.leftCollapsed = false;
    if (narrow) {
      layoutState.rightCollapsed = true;
    }
  }

  function startNextCycle(): void {
    if (pomodoro.completion !== null) {
      pomodoro.start();
    }
  }

  function collapseLeft(): void {
    layoutState.leftCollapsed = true;
  }

  function collapseRight(): void {
    layoutState.rightCollapsed = true;
  }

  function closeOverlays(): void {
    layoutState.leftCollapsed = true;
    layoutState.rightCollapsed = true;
  }
</script>

<div class="app-shell">
  <span class="sr-only" role="status" aria-live="polite">{showChrome ? completionMessage : ''}</span>
  <TopBar
    {leftOpen}
    {rightOpen}
    onToggleLeft={toggleLeft}
    onToggleRight={toggleRight}
    onOpenSearch={() => (searchOpen = true)}
    onOpenBackup={() => (backupOpen = true)}
    onOpenSettings={() => (settingsOpen = true)}
    onOpenSync={() => (syncOpen = true)}
  />

  {#if notice}
    <div class="workspace-notice" role="alert">
      <Icon name="warning" size={15} />
      <span>{notice}</span>
      <button
        type="button"
        aria-label={t.common.closeNotice}
        title={t.common.closeNotice}
        onclick={() => workspace.dismissNotice()}
      >
        <Icon name="x" size={14} />
      </button>
    </div>
  {/if}

  <div class="workspace">
    {#if showChrome && leftOpen}
      <div class="sidebar-slot sidebar-slot--left">
        <LeftSidebar onCollapse={collapseLeft} />
      </div>
    {/if}

    <main id="main-stage" class="stage" tabindex="-1">
      <CenterStage />
    </main>

    {#if showChrome && rightOpen}
      <div class="sidebar-slot sidebar-slot--right">
        <RightSidebar onCollapse={collapseRight} />
      </div>
    {/if}

    {#if showChrome && anyOpen}
      <button
        type="button"
        class="sidebar-scrim"
        aria-label={t.appShell.closeSidebars}
        tabindex={narrow ? 0 : -1}
        onclick={closeOverlays}
      ></button>
    {/if}
  </div>

  {#if showChrome && completion}
    <div class="pomodoro-notice">
      <span class="pomodoro-notice__icon" aria-hidden="true">
        <Icon name={completion.completedMode === 'focus' ? 'check' : 'timer'} size={15} />
      </span>
      <span class="pomodoro-notice__text">{completionMessage}</span>
      <button type="button" class="pomodoro-notice__action" onclick={startNextCycle}>
        {completionActionLabel}
      </button>
      <button
        type="button"
        class="pomodoro-notice__close"
        aria-label={t.appShell.closePomodoroNotice}
        title={t.common.closeNotice}
        onclick={() => pomodoro.dismissCompletion()}
      >
        <Icon name="x" size={13} />
      </button>
    </div>
  {/if}

  {#if showChrome && !leftOpen}
    <PomodoroPill onExpand={expandLeft} />
  {/if}

  {#if showChrome}
    <StatusToast notice={statusNotice} onDismiss={() => workspace.session.dismissStatusNotice()} />
  {/if}

  {#if searchOpen && searchAvailable}
    <SearchDialog onClose={() => (searchOpen = false)} />
  {/if}

  {#if backupOpen}
    <WorkspaceBackupDialog onClose={() => (backupOpen = false)} />
  {/if}

  {#if settingsOpen}
    <SettingsDialog onClose={() => (settingsOpen = false)} />
  {/if}

  {#if syncOpen}
    <NativeSyncDialog onClose={() => (syncOpen = false)} />
  {/if}
</div>

<style>
  .app-shell {
    height: 100vh;
    height: 100dvh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--bg-app);
    color: var(--text-primary);
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .pomodoro-notice {
    position: fixed;
    top: calc(var(--topbar-height) + 12px);
    left: 50%;
    z-index: 55;
    display: flex;
    align-items: center;
    gap: 9px;
    max-width: min(540px, calc(100vw - 24px));
    padding: 8px 9px 8px 11px;
    transform: translateX(-50%);
    border-radius: var(--radius-md);
    border: 1px solid color-mix(in srgb, var(--pomodoro) 48%, var(--border-strong));
    background: var(--bg-elevated);
    color: var(--text-primary);
    box-shadow: var(--shadow-md);
    font-size: 0.78rem;
  }

  .pomodoro-notice__icon {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: var(--pomodoro-soft);
    color: var(--pomodoro);
  }

  .pomodoro-notice__text {
    flex: 1 1 auto;
    min-width: 0;
    line-height: 1.35;
  }

  .pomodoro-notice__action {
    flex: 0 0 auto;
    min-height: 28px;
    padding: 4px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--pomodoro);
    background: var(--pomodoro-soft);
    color: var(--pomodoro);
    font-size: 0.72rem;
    font-weight: 620;
    white-space: nowrap;
    cursor: pointer;
  }

  .pomodoro-notice__action:hover {
    filter: brightness(1.06);
  }

  .pomodoro-notice__close {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }

  .pomodoro-notice__close:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .pomodoro-notice__action:focus-visible,
  .pomodoro-notice__close:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  .workspace-notice {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--danger);
    background: color-mix(in srgb, var(--danger) 11%, var(--bg-sidebar));
    color: var(--danger);
    font-size: 0.78rem;
    line-height: 1.45;
  }

  .workspace-notice span {
    flex: 1 1 auto;
    min-width: 0;
  }

  .workspace-notice button {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: inherit;
  }

  .workspace-notice button:hover {
    background: var(--bg-hover);
  }

  .workspace {
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
  }

  .sidebar-slot {
    flex: 0 0 auto;
    display: flex;
    height: 100%;
    min-height: 0;
  }

  .sidebar-slot--left {
    width: var(--sidebar-left-width);
  }

  .sidebar-slot--right {
    width: var(--sidebar-right-width);
  }

  .stage {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    overflow: auto;
    outline: none;
    background:
      radial-gradient(1100px 560px at 50% -18%, var(--bg-accent-soft), transparent 68%),
      var(--bg-app);
  }

  .sidebar-scrim {
    display: none;
  }

  @media (max-width: 1180px) {
    .app-shell {
      --sidebar-left-width: 248px;
      --sidebar-right-width: 280px;
    }
  }

  @media (max-width: 880px) {
    .sidebar-slot {
      position: fixed;
      top: var(--topbar-height);
      bottom: 0;
      z-index: 40;
      width: min(86vw, 320px);
      height: auto;
      box-shadow: var(--shadow-md);
    }

    .sidebar-slot--left {
      left: 0;
    }

    .sidebar-slot--right {
      right: 0;
    }

    .sidebar-scrim {
      display: block;
      position: fixed;
      inset: var(--topbar-height) 0 0 0;
      z-index: 30;
      padding: 0;
      border: 0;
      background: var(--overlay-backdrop);
      backdrop-filter: blur(2px);
      cursor: default;
    }
  }
</style>
