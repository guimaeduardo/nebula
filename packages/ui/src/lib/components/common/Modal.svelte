<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';

  interface Props {
    title: string;
    onClose: () => void;
    children: Snippet;
  }

  let { title, onClose, children }: Props = $props();
  const t = $derived(i18n.catalog);

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

<div class="modal-backdrop">
  <button
    type="button"
    class="modal-backdrop__hit"
    aria-label={t.common.closeWindow}
    tabindex="-1"
    onclick={onClose}
  ></button>

  <div class="modal" role="dialog" aria-modal="true" aria-label={title}>
    <header class="modal__header">
      <h2 class="modal__title">{title}</h2>
      <button
        type="button"
        class="icon-button icon-button--small"
        aria-label={t.common.closeWindow}
        title={t.common.close}
        onclick={onClose}
      >
        <Icon name="x" size={16} />
      </button>
    </header>
    <div class="modal__body">
      {@render children()}
    </div>
  </div>
</div>

<style>
  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: grid;
    place-items: center;
    padding: 20px;
  }

  .modal-backdrop__hit {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    background: var(--overlay-backdrop);
    backdrop-filter: blur(3px);
    cursor: default;
  }

  .modal {
    position: relative;
    z-index: 1;
    width: min(100%, 560px);
    max-height: min(88vh, 760px);
    display: flex;
    flex-direction: column;
    border-radius: var(--radius-lg);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
    color: var(--text-primary);
    box-shadow: var(--shadow-md);
    overflow: hidden;
  }

  .modal__header {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 14px 14px 20px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .modal__title {
    font-size: 0.98rem;
    font-weight: 660;
  }

  .modal__body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 20px;
  }
</style>
