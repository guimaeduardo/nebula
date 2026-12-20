<script module lang="ts">
  export interface ContextMenuAction {
    id: string;
    label: string;
    title?: string;
    disabled?: boolean;
    onSelect: () => void;
  }

  export interface ContextMenuItem {
    id: string;
    label: string;
    description?: string;
    disabled?: boolean;
    danger?: boolean;
    separatorBefore?: boolean;
    onSelect?: () => void;
    /** Ações rápidas compactas apresentadas na mesma linha do item. */
    actions?: ContextMenuAction[];
  }
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';

  let {
    x,
    y,
    items,
    ariaLabel,
    onClose
  }: {
    x: number;
    y: number;
    items: ContextMenuItem[];
    ariaLabel?: string;
    onClose: () => void;
  } = $props();
  const t = $derived(i18n.catalog);

  let menuEl = $state<HTMLDivElement | null>(null);
  let position = $state<{ left: number; top: number } | null>(null);

  function enabledButtons(): HTMLButtonElement[] {
    if (menuEl === null) {
      return [];
    }
    return [...menuEl.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  }

  function updatePosition(): void {
    if (menuEl === null) {
      return;
    }
    const rect = menuEl.getBoundingClientRect();
    const margin = 8;
    position = {
      left: Math.max(margin, Math.min(x, window.innerWidth - rect.width - margin)),
      top: Math.max(margin, Math.min(y, window.innerHeight - rect.height - margin))
    };
  }

  function focusFirst(): void {
    const first = enabledButtons()[0];
    first?.focus({ preventScroll: true });
  }

  function moveFocus(direction: 1 | -1): void {
    const buttons = enabledButtons();
    if (buttons.length === 0) {
      return;
    }
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = (current + direction + buttons.length) % buttons.length;
    buttons[next]?.focus({ preventScroll: true });
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveFocus(1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveFocus(-1);
    }
  }

  function handlePointerDown(event: PointerEvent): void {
    if (menuEl === null || !(event.target instanceof Node)) {
      return;
    }
    if (!menuEl.contains(event.target)) {
      onClose();
    }
  }

  function choose(item: ContextMenuItem): void {
    if (item.disabled === true) {
      return;
    }
    item.onSelect?.();
  }

  function chooseAction(action: ContextMenuAction): void {
    if (action.disabled === true) {
      return;
    }
    action.onSelect();
  }

  onMount(() => {
    updatePosition();
    focusFirst();

    window.addEventListener('keydown', handleKeydown);
    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('blur', onClose);

    return () => {
      window.removeEventListener('keydown', handleKeydown);
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('blur', onClose);
    };
  });
</script>

<div
  bind:this={menuEl}
  class="context-menu"
  class:context-menu--placing={position === null}
  role="menu"
  tabindex="-1"
  aria-label={ariaLabel ?? t.common.actions}
  style:left={`${position?.left ?? 0}px`}
  style:top={`${position?.top ?? 0}px`}
  oncontextmenu={(event) => event.preventDefault()}
>
  {#each items as item (item.id)}
    {#if item.separatorBefore}
      <div class="context-menu__separator" role="separator"></div>
    {/if}
    {#if item.actions && item.actions.length > 0}
      <div
        class="context-menu__row"
        class:context-menu__row--disabled={item.disabled === true}
        role="group"
        aria-label={item.label}
        title={item.description}
      >
        <span class="context-menu__label">{item.label}</span>
        <span class="context-menu__actions">
          {#each item.actions as action (action.id)}
            <button
              type="button"
              class="context-menu__action"
              role="menuitem"
              disabled={item.disabled === true || action.disabled === true}
              aria-disabled={item.disabled === true || action.disabled === true ? 'true' : undefined}
              title={action.title}
              onclick={() => chooseAction(action)}
            >
              {action.label}
            </button>
          {/each}
        </span>
      </div>
    {:else}
      <button
        type="button"
        class="context-menu__item"
        class:context-menu__item--disabled={item.disabled === true}
        class:context-menu__item--danger={item.danger === true}
        role="menuitem"
        disabled={item.disabled === true}
        aria-disabled={item.disabled === true ? 'true' : undefined}
        title={item.description}
        onclick={() => choose(item)}
      >
        <span class="context-menu__label">{item.label}</span>
        {#if item.description}
          <span class="context-menu__description">{item.description}</span>
        {/if}
      </button>
    {/if}
  {/each}
</div>

<style>
  .context-menu {
    position: fixed;
    z-index: 1200;
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: max-content;
    min-width: 224px;
    max-width: min(300px, calc(100vw - 16px));
    padding: 6px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-md);
    background: var(--bg-elevated);
    box-shadow: var(--shadow-md);
  }

  .context-menu--placing {
    visibility: hidden;
  }

  .context-menu__separator {
    height: 1px;
    margin: 4px 6px;
    background: var(--border-subtle);
  }

  .context-menu__item {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    width: 100%;
    padding: 7px 9px;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-primary);
    text-align: left;
    transition:
      background-color var(--transition-fast),
      color var(--transition-fast);
  }

  .context-menu__item:hover:not(:disabled),
  .context-menu__item:focus-visible {
    background: var(--bg-hover);
  }

  .context-menu__item:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -2px;
  }

  .context-menu__item--disabled {
    color: var(--text-muted);
  }

  .context-menu__item--danger:not(:disabled) {
    color: var(--danger);
  }

  .context-menu__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 4px 6px 4px 9px;
    border-radius: var(--radius-xs);
  }

  .context-menu__row:hover {
    background: var(--bg-hover);
  }

  .context-menu__row--disabled {
    color: var(--text-muted);
  }

  .context-menu__actions {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    flex: 0 0 auto;
  }

  .context-menu__action {
    min-width: 29px;
    height: 24px;
    padding: 0 6px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 0.66rem;
    font-weight: 650;
    line-height: 1;
  }

  .context-menu__action:hover:not(:disabled) {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  .context-menu__action:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  .context-menu__action:disabled {
    opacity: 0.45;
  }

  .context-menu__label {
    font-size: 0.78rem;
    font-weight: 580;
    line-height: 1.3;
  }

  .context-menu__description {
    color: var(--text-muted);
    font-size: 0.66rem;
    line-height: 1.4;
    white-space: normal;
    text-wrap: pretty;
  }
</style>
