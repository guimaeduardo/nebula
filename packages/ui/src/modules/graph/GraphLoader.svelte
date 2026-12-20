<script lang="ts">
  import { onMount, type Component } from 'svelte';
  import type { ProjectGraph } from '@nebula/core-indexer';
  import Icon from '#lib/components/Icon.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';

  interface Props {
    slug: string;
    graph: ProjectGraph;
    selectedPath: string | null;
    onOpenFile: (path: string) => Promise<boolean>;
    onClose: () => void;
  }

  let { slug, graph, selectedPath, onOpenFile, onClose }: Props = $props();
  const t = $derived(i18n.catalog);

  let GraphView = $state<Component<Props> | null>(null);
  let failed = $state(false);

  onMount(() => {
    let cancelled = false;
    import('./GraphView.svelte')
      .then((module) => {
        if (!cancelled) {
          GraphView = module.default;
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

{#if GraphView !== null}
  <GraphView {slug} {graph} {selectedPath} {onOpenFile} {onClose} />
{:else if failed}
  <section class="graph-loader" role="alert">
    <span class="graph-loader__icon"><Icon name="warning" size={22} /></span>
    <p>{t.starMap.loadError}</p>
  </section>
{:else}
  <section class="graph-loader" aria-live="polite">
    <span class="graph-loader__icon"><Icon name="graph" size={22} /></span>
    <p>{t.starMap.loading}</p>
  </section>
{/if}

<style>
  .graph-loader {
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

  .graph-loader__icon {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--bg-elevated);
    color: var(--accent);
  }
</style>
