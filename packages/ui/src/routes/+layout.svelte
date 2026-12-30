<script lang="ts">
  import '#lib/themes/themes.css';
  import '../app.css';
  import type { LayoutProps } from './$types';
  import { AuthController } from '#lib/auth/AuthController.svelte.ts';
  import { setAuthController } from '#lib/auth/context.ts';
  import { createStorageAdapter, isTauriRuntime, setStorageAdapter } from '#lib/storage/index.ts';
  import { initTheme } from '#lib/themes/theme.svelte.ts';
  import { WorkspaceController } from '#lib/workspace/workspace.svelte.ts';
  import { setWorkspaceController } from '#lib/workspace/context.ts';

  let { children }: LayoutProps = $props();

  initTheme();
  const storage = createStorageAdapter();
  setStorageAdapter(storage);
  const workspace = new WorkspaceController(storage);
  setWorkspaceController(workspace);
  const auth = new AuthController(storage, {
    onReady: () => void workspace.boot(),
    onLoggedOut: () => window.location.reload()
  });
  setAuthController(auth);
  if (isTauriRuntime()) {
    auth.phase = 'ready';
    void workspace.boot();
  } else {
    void auth.init();
  }
</script>

<svelte:head>
  <title>Nebula</title>
  <meta name="description" content="Workspace de produtividade local-first." />
  <link rel="icon" href="/favicon.svg" />
</svelte:head>

{@render children()}
