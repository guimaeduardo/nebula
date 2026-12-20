<script lang="ts">
  import Modal from '#lib/components/common/Modal.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';

  interface Props {
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel?: string;
    danger?: boolean;
    busy?: boolean;
    error?: string | null;
    onConfirm: () => void;
    onCancel: () => void;
  }

  let {
    title,
    message,
    confirmLabel,
    cancelLabel,
    danger = false,
    busy = false,
    error = null,
    onConfirm,
    onCancel
  }: Props = $props();
  const t = $derived(i18n.catalog);
</script>

<Modal {title} onClose={() => { if (!busy) onCancel(); }}>
  <p class="confirm__message">{message}</p>
  {#if error}
    <p class="confirm__error" role="alert">{error}</p>
  {/if}
  <div class="confirm__actions">
    <button type="button" class="confirm__button" disabled={busy} onclick={onCancel}>
      {cancelLabel ?? t.common.cancel}
    </button>
    <button
      type="button"
      class="confirm__button confirm__button--primary"
      class:confirm__button--danger={danger}
      disabled={busy}
      aria-busy={busy}
      onclick={onConfirm}
    >
      {confirmLabel}
    </button>
  </div>
</Modal>

<style>
  .confirm__message {
    color: var(--text-secondary);
    font-size: 0.84rem;
    line-height: 1.6;
    text-wrap: pretty;
  }

  .confirm__error {
    margin-top: 12px;
    padding: 9px 11px;
    border: 1px solid var(--danger);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
    color: var(--danger);
    font-size: 0.76rem;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }

  .confirm__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 20px;
  }

  .confirm__button {
    height: 34px;
    padding: 0 13px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 0.78rem;
    font-weight: 600;
  }

  .confirm__button:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .confirm__button:disabled {
    opacity: 0.62;
  }

  .confirm__button--primary {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  .confirm__button--danger {
    border-color: color-mix(in srgb, var(--danger) 55%, transparent);
    background: color-mix(in srgb, var(--danger) 14%, transparent);
    color: var(--danger);
  }
</style>
