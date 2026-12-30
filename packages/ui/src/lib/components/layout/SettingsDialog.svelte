<script lang="ts">
  import Modal from '#lib/components/common/Modal.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import SyncTokensPanel from '#lib/sync-tokens/SyncTokensPanel.svelte';

  interface Props {
    onClose: () => void;
  }

  let { onClose }: Props = $props();
  const t = $derived(i18n.catalog);
</script>

<Modal title={t.settings.title} {onClose}>
  <div class="settings">
    <nav class="settings__nav" aria-label={t.settings.navLabel}>
      <button type="button" class="settings__tab settings__tab--active" aria-current="page">
        <Icon name="link" size={15} />
        {t.settings.syncTokens.nav}
      </button>
    </nav>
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

  .settings__panel {
    min-width: 0;
  }
</style>
