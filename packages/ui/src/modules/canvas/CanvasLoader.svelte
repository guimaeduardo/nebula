<script lang="ts">
  import { onMount, type Component, type Snippet } from 'svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';

  interface Props {
    headerAction?: Snippet;
  }

  let { headerAction }: Props = $props();
  const t = $derived(i18n.catalog);

  let CanvasBoard = $state<Component<{ headerAction?: Snippet }> | null>(null);
  let failed = $state(false);

  onMount(() => {
    let cancelled = false;
    import('./CanvasBoard.svelte')
      .then((module) => {
        if (!cancelled) {
          CanvasBoard = module.default;
        }
      })
      .catch(() => {
        if (!cancelled) {
          failed = true;
        }
      });
    return () => {
      cancelled = true;
    };
  });
</script>

{#if CanvasBoard !== null}
  <CanvasBoard {headerAction} />
{:else if failed}
  <section class="canvas-loader" role="alert">
    <span class="canvas-loader__icon"><Icon name="warning" size={22} /></span>
    <p>{t.canvas.loader.loadError}</p>
  </section>
{:else}
  <section class="canvas-loader" aria-live="polite">
    <span class="canvas-loader__icon"><Icon name="refresh" size={22} /></span>
    <p>{t.canvas.loader.loading}</p>
  </section>
{/if}

<style>
  .canvas-loader {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    width: 100%;
    height: 100%;
    color: var(--text-muted);
    font-size: 0.8rem;
  }

  .canvas-loader__icon {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    color: var(--success);
  }
</style>
