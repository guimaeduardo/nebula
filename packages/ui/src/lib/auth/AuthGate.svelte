<script lang="ts">
  import AppShell from '#lib/components/layout/AppShell.svelte';
  import { getAuthController } from './context.ts';
  import AuthScreen from './AuthScreen.svelte';

  const auth = getAuthController();
</script>

{#if auth.phase === 'ready'}
  <AppShell />
{:else}
  <AuthScreen mode={auth.phase} />
{/if}
