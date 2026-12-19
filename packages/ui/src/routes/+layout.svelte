<script lang="ts">
  import '#lib/themes/themes.css';
  import '../app.css';
  import type { LayoutProps } from './$types';
  import { LocalAdapter, setStorageAdapter } from '#lib/storage/index.ts';
  import { initTheme } from '#lib/themes/theme.svelte.ts';

  let { children }: LayoutProps = $props();

  initTheme();
  setStorageAdapter(new LocalAdapter());
</script>

<svelte:head>
  <title>Nebula</title>
  <meta name="description" content="Workspace de produtividade local-first." />
  <link rel="icon" href="/favicon.svg" />
</svelte:head>

{@render children()}
