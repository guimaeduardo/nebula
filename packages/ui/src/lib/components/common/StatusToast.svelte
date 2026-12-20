<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import type { StatusNotice } from '#lib/workspace/projectSession.svelte.ts';

  interface Props {
    notice: StatusNotice | null;
    onDismiss: () => void;
  }

  let { notice, onDismiss }: Props = $props();
  const t = $derived(i18n.catalog);

  $effect(() => {
    const current = notice;
    if (current === null) {
      return;
    }
    const timer = setTimeout(onDismiss, 6000);
    return () => clearTimeout(timer);
  });
</script>

{#if notice}
  <div
    class="status-toast status-toast--{notice.tone}"
    role={notice.tone === 'warning' ? 'alert' : 'status'}
    aria-live="polite"
  >
    <span class="status-toast__icon" aria-hidden="true">
      <Icon name={notice.tone === 'warning' ? 'warning' : 'check'} size={14} />
    </span>
    <span class="status-toast__message">{notice.message}</span>
    <button
      type="button"
      class="status-toast__close"
      aria-label={t.common.closeNotice}
      title={t.common.closeNotice}
      onclick={onDismiss}
    >
      <Icon name="x" size={13} />
    </button>
  </div>
{/if}

<style>
  .status-toast {
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 60;
    display: flex;
    align-items: flex-start;
    gap: 9px;
    width: max-content;
    max-width: min(380px, calc(100vw - 24px));
    padding: 9px 9px 9px 11px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
    color: var(--text-primary);
    box-shadow: var(--shadow-md);
    font-size: 0.78rem;
    line-height: 1.45;
  }

  .status-toast--info {
    border-color: color-mix(in srgb, var(--success) 45%, var(--border-strong));
  }

  .status-toast--warning {
    border-color: color-mix(in srgb, var(--warning) 55%, var(--border-strong));
  }

  .status-toast__icon {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--bg-accent-soft);
    color: var(--success);
  }

  .status-toast--warning .status-toast__icon {
    background: color-mix(in srgb, var(--warning) 14%, transparent);
    color: var(--warning);
  }

  .status-toast__message {
    flex: 1 1 auto;
    min-width: 0;
    padding-top: 2px;
    overflow-wrap: anywhere;
  }

  .status-toast__close {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }

  .status-toast__close:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .status-toast__close:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  @media (max-width: 600px) {
    .status-toast {
      right: 12px;
      bottom: 12px;
    }
  }
</style>
