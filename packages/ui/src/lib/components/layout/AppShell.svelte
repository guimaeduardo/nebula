<script lang="ts">
  import { onMount } from 'svelte';
  import { layoutState } from '#lib/state/layout.svelte.ts';
  import CenterStage from './CenterStage.svelte';
  import LeftSidebar from './LeftSidebar.svelte';
  import PomodoroPill from './PomodoroPill.svelte';
  import RightSidebar from './RightSidebar.svelte';
  import TopBar from './TopBar.svelte';

  const NARROW_QUERY = '(max-width: 880px)';

  let narrow = $state(false);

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
        event.key === 'Escape' &&
        narrow &&
        (!layoutState.leftCollapsed || !layoutState.rightCollapsed)
      ) {
        layoutState.leftCollapsed = true;
        layoutState.rightCollapsed = true;
      }
    };
    window.addEventListener('keydown', handleKeydown);

    return () => {
      mediaQuery.removeEventListener('change', syncViewport);
      window.removeEventListener('keydown', handleKeydown);
    };
  });

  const leftOpen = $derived(!layoutState.leftCollapsed);
  const rightOpen = $derived(!layoutState.rightCollapsed);
  const anyOpen = $derived(leftOpen || rightOpen);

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
  <TopBar {leftOpen} {rightOpen} onToggleLeft={toggleLeft} onToggleRight={toggleRight} />

  <div class="workspace">
    {#if leftOpen}
      <div class="sidebar-slot sidebar-slot--left">
        <LeftSidebar onCollapse={collapseLeft} />
      </div>
    {/if}

    <main id="main-stage" class="stage" tabindex="-1">
      <CenterStage />
    </main>

    {#if rightOpen}
      <div class="sidebar-slot sidebar-slot--right">
        <RightSidebar onCollapse={collapseRight} />
      </div>
    {/if}

    {#if anyOpen}
      <button
        type="button"
        class="sidebar-scrim"
        aria-label="Fechar barras laterais"
        tabindex={narrow ? 0 : -1}
        onclick={closeOverlays}
      ></button>
    {/if}
  </div>

  {#if !leftOpen}
    <PomodoroPill />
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
