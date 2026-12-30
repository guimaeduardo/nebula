<script lang="ts">
  import Modal from '#lib/components/common/Modal.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { getAuthController } from '#lib/auth/context.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import SyncTokensPanel from '#lib/sync-tokens/SyncTokensPanel.svelte';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  interface Props {
    onClose: () => void;
  }

  let { onClose }: Props = $props();
  const auth = getAuthController();
  const workspace = getWorkspaceController();
  const t = $derived(i18n.catalog);

  let signingOut = $state(false);
  let signOutError = $state<string | null>(null);

  async function signOut(): Promise<void> {
    if (signingOut) {
      return;
    }
    signingOut = true;
    signOutError = null;
    try {
      const saved = await workspace.flushBeforeClose();
      if (!saved) {
        signOutError = t.settings.signOutError;
        return;
      }
      await auth.logout();
    } catch {
      signOutError = t.settings.signOutError;
    } finally {
      signingOut = false;
    }
  }
</script>

<Modal title={t.settings.title} {onClose}>
  <div class="settings">
    <nav class="settings__nav" aria-label={t.settings.navLabel}>
      <button type="button" class="settings__tab settings__tab--active" aria-current="page">
        <Icon name="link" size={15} />
        {t.settings.syncTokens.nav}
      </button>
      <button
        type="button"
        class="settings__signout"
        disabled={signingOut}
        aria-busy={signingOut}
        onclick={() => void signOut()}
      >
        {signingOut ? t.settings.signingOut : t.settings.signOut}
      </button>
    </nav>
    {#if signOutError}
      <p class="settings__error" role="alert">{signOutError}</p>
    {/if}
    <div class="settings__panel">
      <SyncTokensPanel />
    </div>
  </div>
</Modal>

<style>
  .settings {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .settings__nav {
    display: flex;
    gap: 6px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .settings__tab {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 32px;
    padding: 0 11px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-secondary);
    font-size: 0.78rem;
    font-weight: 600;
  }

  .settings__tab--active {
    border-color: var(--border-accent);
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: var(--text-primary);
  }

  .settings__signout {
    margin-left: auto;
    height: 32px;
    padding: 0 10px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-secondary);
    font-size: 0.75rem;
    font-weight: 600;
  }

  .settings__signout:hover:not(:disabled) {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .settings__signout:disabled {
    opacity: 0.55;
  }

  .settings__error {
    padding: 8px 10px;
    border: 1px solid var(--danger);
    border-radius: var(--radius-sm);
    color: var(--danger);
    font-size: 0.75rem;
    line-height: 1.45;
  }

  .settings__panel {
    min-width: 0;
  }
</style>
