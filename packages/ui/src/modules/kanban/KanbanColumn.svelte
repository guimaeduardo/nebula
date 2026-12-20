<script lang="ts">
  import type {
    KanbanCard as KanbanCardModel,
    KanbanColumn as KanbanColumnModel
  } from '@nebula/shared';
  import Icon from '#lib/components/Icon.svelte';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import type { DropTarget } from './kanbanDrag.svelte.ts';
  import KanbanCard from './KanbanCard.svelte';

  interface Props {
    column: KanbanColumnModel;
    cards: KanbanCardModel[];
    index: number;
    totalColumns: number;
    renaming: boolean;
    draggedColumn: boolean;
    draggingCardId: string | null;
    dropTarget: DropTarget | null;
    columnDropBefore: boolean;
    columnDropEnd: boolean;
    onStartRename: (columnId: string) => void;
    onCommitRename: (columnId: string, title: string) => void;
    onCancelRename: () => void;
    onMoveColumn: (columnId: string, direction: -1 | 1) => void;
    onDeleteColumn: (columnId: string) => void;
    onAddCard: (columnId: string, title: string) => void;
    onOpenCard: (cardId: string) => void;
    onOpenLinkedNote: (path: string) => void;
    onOpenWikilink: (target: string) => void;
    onCardDragStart: (event: PointerEvent, cardId: string, columnId: string) => void;
    onColumnDragStart: (event: PointerEvent, columnId: string) => void;
  }

  let {
    column,
    cards,
    index,
    totalColumns,
    renaming,
    draggedColumn,
    draggingCardId,
    dropTarget,
    columnDropBefore,
    columnDropEnd,
    onStartRename,
    onCommitRename,
    onCancelRename,
    onMoveColumn,
    onDeleteColumn,
    onAddCard,
    onOpenCard,
    onOpenLinkedNote,
    onOpenWikilink,
    onCardDragStart,
    onColumnDragStart
  }: Props = $props();

  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);

  let menuOpen = $state(false);
  let menuEl = $state<HTMLDivElement | null>(null);
  let renameInput = $state<HTMLInputElement | null>(null);
  let titleDraft = $state('');
  let renameSettled = false;
  let composerOpen = $state(false);
  let composerInput = $state<HTMLInputElement | null>(null);
  let newCardTitle = $state('');

  const cardDrop = $derived(
    dropTarget?.kind === 'card' && dropTarget.columnId === column.id ? dropTarget : null
  );

  $effect(() => {
    if (renaming) {
      titleDraft = column.title;
      renameSettled = false;
      renameInput?.focus();
      renameInput?.select();
    }
  });

  $effect(() => {
    if (composerOpen && composerInput !== null) {
      composerInput.focus();
    }
  });

  $effect(() => {
    if (!menuOpen) {
      return;
    }
    const closeOnPointer = (event: PointerEvent): void => {
      if (menuEl !== null && event.target instanceof Node && menuEl.contains(event.target)) {
        return;
      }
      menuOpen = false;
    };
    const closeOnKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        menuOpen = false;
      }
    };
    window.addEventListener('pointerdown', closeOnPointer, true);
    window.addEventListener('keydown', closeOnKey);
    return () => {
      window.removeEventListener('pointerdown', closeOnPointer, true);
      window.removeEventListener('keydown', closeOnKey);
    };
  });

  function startRename(): void {
    menuOpen = false;
    onStartRename(column.id);
  }

  function commitRename(): void {
    if (renameSettled) {
      return;
    }
    renameSettled = true;
    const clean = titleDraft.trim();
    if (clean.length > 0 && clean !== column.title) {
      onCommitRename(column.id, clean);
    } else {
      onCancelRename();
    }
  }

  function handleRenameKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitRename();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      renameSettled = true;
      onCancelRename();
    }
  }

  function handleRenameBlur(): void {
    commitRename();
  }

  function handleMenuAction(action: () => void): void {
    menuOpen = false;
    action();
  }

  function handleColumnDragPointerDown(event: PointerEvent): void {
    event.stopPropagation();
    onColumnDragStart(event, column.id);
  }

  function submitCard(event: SubmitEvent): void {
    event.preventDefault();
    const title = newCardTitle.trim();
    if (title.length === 0) {
      composerInput?.focus();
      return;
    }
    onAddCard(column.id, title);
    newCardTitle = '';
    composerInput?.focus();
  }

  function handleComposerKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      composerOpen = false;
      newCardTitle = '';
    }
  }
</script>

<section
  class="column"
  class:column--dragging={draggedColumn}
  class:column--drop-before={columnDropBefore}
  class:column--drop-end={columnDropEnd}
  class:column--drop-active={cardDrop !== null}
  data-kanban-column={column.id}
  aria-label={t.kanban.column.aria(column.title)}
>
  <header class="column__header">
    <button
      type="button"
      class="column__handle"
      aria-label={t.kanban.column.dragAria(column.title)}
      title={t.kanban.column.dragTitle}
      onpointerdown={handleColumnDragPointerDown}
    >
      <Icon name="grip" size={14} />
    </button>

    {#if renaming}
      <input
        bind:this={renameInput}
        class="column__rename"
        type="text"
        aria-label={t.kanban.column.nameAria}
        bind:value={titleDraft}
        onkeydown={handleRenameKeydown}
        onblur={handleRenameBlur}
      />
    {:else}
      <h3 class="column__title" title={t.kanban.column.renameHint} ondblclick={startRename}>
        {column.title}
      </h3>
    {/if}

    <span
      class="column__count"
      title={t.kanban.column.countTitle(cards.length, formatNumber(cards.length, locale))}
    >
      {formatNumber(cards.length, locale)}
    </span>

    <div class="column__menu-wrap">
      <button
        type="button"
        class="icon-button icon-button--small"
        aria-label={t.kanban.column.optionsAria(column.title)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        title={t.kanban.column.optionsTitle}
        onclick={() => (menuOpen = !menuOpen)}
      >
        <Icon name="more" size={16} />
      </button>

      {#if menuOpen}
        <div bind:this={menuEl} class="column__menu" role="menu">
          <button
            type="button"
            class="column__menu-item"
            role="menuitem"
            onclick={() => handleMenuAction(startRename)}
          >
            {t.kanban.column.rename}
          </button>
          <button
            type="button"
            class="column__menu-item"
            role="menuitem"
            disabled={index === 0}
            onclick={() => handleMenuAction(() => onMoveColumn(column.id, -1))}
          >
            {t.kanban.column.moveLeft}
          </button>
          <button
            type="button"
            class="column__menu-item"
            role="menuitem"
            disabled={index === totalColumns - 1}
            onclick={() => handleMenuAction(() => onMoveColumn(column.id, 1))}
          >
            {t.kanban.column.moveRight}
          </button>
          <div class="column__menu-separator" role="separator"></div>
          <button
            type="button"
            class="column__menu-item column__menu-item--danger"
            role="menuitem"
            onclick={() => handleMenuAction(() => onDeleteColumn(column.id))}
          >
            {t.kanban.column.delete(cards.length, formatNumber(cards.length, locale))}
          </button>
        </div>
      {/if}
    </div>
  </header>

  <div class="column__cards" data-kanban-card-list>
    {#each cards as card (card.id)}
      <KanbanCard
        {card}
        columnId={column.id}
        dropBefore={cardDrop !== null && cardDrop.beforeCardId === card.id}
        dragging={draggingCardId === card.id}
        {onOpenLinkedNote}
        {onOpenWikilink}
        onOpen={(cardId) => onOpenCard(cardId)}
        onDragStart={onCardDragStart}
      />
    {/each}

    {#if cards.length === 0 && !composerOpen}
      <p class="column__empty">{t.kanban.column.empty}</p>
    {/if}
  </div>

  <footer class="column__footer">
    {#if composerOpen}
      <form class="composer" onsubmit={submitCard}>
        <input
          bind:this={composerInput}
          class="composer__input"
          type="text"
          placeholder={t.kanban.column.cardTitlePlaceholder}
          aria-label={t.kanban.column.newCardAria(column.title)}
          bind:value={newCardTitle}
          onkeydown={handleComposerKeydown}
        />
        <div class="composer__actions">
          <span class="composer__hint">{t.kanban.column.composerHint}</span>
          <button type="submit" class="composer__submit" disabled={newCardTitle.trim().length === 0}>
            {t.kanban.column.add}
          </button>
        </div>
      </form>
    {:else}
      <button type="button" class="column__add" onclick={() => (composerOpen = true)}>
        <Icon name="plus" size={13} />
        {t.kanban.column.addCard}
      </button>
    {/if}
  </footer>
</section>

<style>
  .column {
    position: relative;
    flex: 0 0 auto;
    display: flex;
    flex-direction: column;
    width: 286px;
    max-height: 100%;
    min-height: 0;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
    background: color-mix(in srgb, var(--bg-sidebar) 72%, var(--bg-app));
    transition:
      border-color var(--transition-fast),
      box-shadow var(--transition-fast),
      opacity var(--transition-fast);
  }

  .column--dragging {
    opacity: 0.45;
    border-style: dashed;
  }

  .column--drop-before {
    box-shadow: -4px 0 0 var(--accent);
  }

  .column--drop-end {
    box-shadow: 4px 0 0 var(--accent);
  }

  .column--drop-active {
    border-color: var(--border-accent);
  }

  .column__header {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 9px 8px 8px 6px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .column__handle {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 22px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-muted);
    opacity: 0.6;
    cursor: grab;
    touch-action: none;
  }

  .column__handle:hover,
  .column__handle:focus-visible {
    opacity: 1;
    background: var(--bg-hover);
  }

  .column__handle:active {
    cursor: grabbing;
  }

  .column__title {
    flex: 1 1 auto;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-primary);
    font-size: 0.8rem;
    font-weight: 650;
    line-height: 1.3;
    cursor: text;
  }

  .column__rename {
    flex: 1 1 auto;
    min-width: 0;
    height: 28px;
    padding: 0 7px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-accent);
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 0.79rem;
    font-weight: 620;
  }

  .column__rename:focus {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  .column__count {
    flex: 0 0 auto;
    min-width: 22px;
    padding: 2px 6px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-muted);
    font-size: 0.65rem;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  .column__menu-wrap {
    position: relative;
    flex: 0 0 auto;
  }

  .column__menu {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    z-index: 30;
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: max-content;
    min-width: 196px;
    padding: 5px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
    box-shadow: var(--shadow-md);
  }

  .column__menu-item {
    width: 100%;
    padding: 7px 8px;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-primary);
    font-size: 0.75rem;
    font-weight: 540;
    text-align: left;
  }

  .column__menu-item:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .column__menu-item:disabled {
    color: var(--text-muted);
    opacity: 0.55;
  }

  .column__menu-item--danger {
    color: var(--danger);
  }

  .column__menu-separator {
    height: 1px;
    margin: 3px 5px;
    background: var(--border-subtle);
  }

  .column__cards {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 9px;
  }

  .column__empty {
    margin: 2px 0;
    padding: 14px 8px;
    border-radius: var(--radius-sm);
    border: 1px dashed var(--border-strong);
    color: var(--text-muted);
    font-size: 0.72rem;
    text-align: center;
  }

  .column__footer {
    flex: 0 0 auto;
    padding: 8px 9px 10px;
    border-top: 1px solid var(--border-subtle);
  }

  .column__add {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    width: 100%;
    height: 32px;
    border-radius: var(--radius-sm);
    border: 1px dashed var(--border-strong);
    background: transparent;
    color: var(--text-secondary);
    font-size: 0.73rem;
    font-weight: 560;
    transition:
      border-color var(--transition-fast),
      background-color var(--transition-fast),
      color var(--transition-fast);
  }

  .column__add:hover {
    border-color: var(--border-accent);
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .composer {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .composer__input {
    width: 100%;
    height: 32px;
    padding: 0 8px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-accent);
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 0.78rem;
  }

  .composer__input:focus {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  .composer__actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .composer__hint {
    color: var(--text-muted);
    font-size: 0.62rem;
  }

  .composer__submit {
    height: 26px;
    padding: 0 9px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
    font-size: 0.7rem;
    font-weight: 600;
  }

  .composer__submit:disabled {
    opacity: 0.45;
  }
</style>
