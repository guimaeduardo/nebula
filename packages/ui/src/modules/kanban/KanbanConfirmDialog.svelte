<script lang="ts">
  import Modal from '#lib/components/common/Modal.svelte';

  interface Props {
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel?: string;
    danger?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
  }

  let {
    title,
    message,
    confirmLabel,
    cancelLabel = 'Cancelar',
    danger = false,
    onConfirm,
    onCancel
  }: Props = $props();
</script>

<Modal {title} onClose={onCancel}>
  <p class="confirm__message">{message}</p>
  <div class="confirm__actions">
    <button type="button" class="confirm__button" onclick={onCancel}>{cancelLabel}</button>
    <button
      type="button"
      class="confirm__button confirm__button--primary"
      class:confirm__button--danger={danger}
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

  .confirm__button:hover {
    background: var(--bg-hover);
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
