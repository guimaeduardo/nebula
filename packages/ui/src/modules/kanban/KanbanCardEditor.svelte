<script lang="ts">
  import { untrack } from 'svelte';
  import type { IndexedFile } from '@nebula/core-indexer';
  import {
    CARD_COLOR_IDS,
    normalizeTag,
    type KanbanCard,
    type KanbanCardPatch,
    type KanbanColumn
  } from '@nebula/shared';
  import Icon from '#lib/components/Icon.svelte';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { CARD_COLOR_PALETTES, resolveCardColor } from '#lib/themes/cardColors.ts';
  import { markdownAutocomplete } from '#lib/editor/autocomplete/markdownAutocomplete.svelte.ts';
  import Modal from '#lib/components/common/Modal.svelte';
  import KanbanRichText from './KanbanRichText.svelte';

  interface NoteOption {
    path: string;
    title: string;
  }

  interface Props {
    card: KanbanCard;
    columns: KanbanColumn[];
    currentColumnId: string | null;
    notes: NoteOption[];
    completionFiles: readonly IndexedFile[];
    completionTags: readonly string[];
    currentPath: string | null;
    onPatch: (patch: KanbanCardPatch) => void;
    onToggleChecklist: (itemId: string) => void;
    onAddChecklist: (text: string) => void;
    onRemoveChecklist: (itemId: string) => void;
    onMoveToColumn: (columnId: string) => void;
    onOpenLinkedNote: (path: string) => void;
    onOpenWikilink: (target: string) => void;
    onFocusCard: () => void;
    onDelete: () => void;
    onClose: () => void;
  }

  let {
    card,
    columns,
    currentColumnId,
    notes,
    completionFiles,
    completionTags,
    currentPath,
    onPatch,
    onToggleChecklist,
    onAddChecklist,
    onRemoveChecklist,
    onMoveToColumn,
    onOpenLinkedNote,
    onOpenWikilink,
    onFocusCard,
    onDelete,
    onClose
  }: Props = $props();

  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);

  let titleDraft = $state(untrack(() => card.title));
  let newItemText = $state('');
  let checklistInput = $state<HTMLInputElement | null>(null);
  let tagDraft = $state('');
  let tagError = $state<string | null>(null);
  let confirmDelete = $state(false);

  const selectedColor = $derived(resolveCardColor(card.color)?.id ?? null);
  const doneCount = $derived(card.checklist.filter((item) => item.done).length);
  const totalCount = $derived(card.checklist.length);
  const linkedNoteMissing = $derived(
    card.linkedNote !== undefined &&
      card.linkedNote !== null &&
      card.linkedNote.length > 0 &&
      !notes.some((note) => note.path === card.linkedNote)
  );

  function handleTitleInput(event: Event): void {
    const value = (event.currentTarget as HTMLInputElement).value;
    titleDraft = value;
    const clean = value.trim();
    if (clean.length > 0) {
      onPatch({ title: clean });
    }
  }

  function handleTitleBlur(): void {
    titleDraft = card.title;
  }

  function handleDescriptionInput(event: Event): void {
    onPatch({ description: (event.currentTarget as HTMLTextAreaElement).value });
  }

  function handleDescriptionComplete(value: string): void {
    onPatch({ description: value });
  }

  function addChecklistItem(event: SubmitEvent): void {
    event.preventDefault();
    const text = newItemText.trim();
    if (text.length === 0) {
      checklistInput?.focus();
      return;
    }
    onAddChecklist(text);
    newItemText = '';
    checklistInput?.focus();
  }

  function addTag(): void {
    const raw = tagDraft.trim();
    if (raw.length === 0) {
      return;
    }
    const tag = normalizeTag(raw);
    if (tag === null) {
      tagError = t.kanban.editor.invalidTag;
      return;
    }
    tagError = null;
    if (!card.tags.includes(tag)) {
      onPatch({ tags: [...card.tags, tag] });
    }
    tagDraft = '';
  }

  function handleTagKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      addTag();
    } else if (event.key === 'Escape') {
      event.stopPropagation();
      tagDraft = '';
      tagError = null;
    }
  }

  function removeTag(tag: string): void {
    onPatch({ tags: card.tags.filter((entry) => entry !== tag) });
  }

  function handleDueDateChange(event: Event): void {
    const value = (event.currentTarget as HTMLInputElement).value;
    onPatch({ dueDate: value.length > 0 ? value : null });
  }

  function handleLinkedNoteChange(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value;
    onPatch({ linkedNote: value.length > 0 ? value : null });
  }

  function handleColumnChange(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value;
    if (value.length > 0) {
      onMoveToColumn(value);
    }
  }
</script>

<Modal title={t.kanban.editor.title} onClose={onClose}>
  <div class="editor">
    <label class="field">
      <span class="field__label">{t.kanban.editor.titleLabel}</span>
      <input
        class="field__input"
        type="text"
        value={titleDraft}
        oninput={handleTitleInput}
        onblur={handleTitleBlur}
        placeholder={t.kanban.editor.titlePlaceholder}
      />
    </label>

    <label class="field">
      <span class="field__label">{t.kanban.editor.descriptionLabel}</span>
      <textarea
        class="field__textarea"
        rows="6"
        value={card.description}
        oninput={handleDescriptionInput}
        use:markdownAutocomplete={{
          files: completionFiles,
          tags: completionTags,
          currentPath,
          onApply: handleDescriptionComplete
        }}
        placeholder={t.kanban.editor.descriptionPlaceholder}
      ></textarea>
    </label>

    {#if card.description.trim().length > 0}
      <section class="preview" aria-label={t.kanban.editor.previewAria}>
        <span class="field__label">{t.kanban.editor.preview}</span>
        <div class="preview__body">
          <KanbanRichText text={card.description} {onOpenWikilink} />
        </div>
      </section>
    {/if}

    <section class="field" aria-labelledby="checklist-title">
      <div class="field__row">
        <span id="checklist-title" class="field__label">{t.kanban.editor.checklist}</span>
        {#if totalCount > 0}
          <span class="field__counter">{formatNumber(doneCount, locale)}/{formatNumber(totalCount, locale)}</span>
        {/if}
      </div>

      {#if card.checklist.length > 0}
        <ul class="checklist">
          {#each card.checklist as item (item.id)}
            <li class="checklist__item" class:checklist__item--done={item.done}>
              <input
                type="checkbox"
                checked={item.done}
                aria-label={t.kanban.editor.completeItemAria(item.text)}
                onchange={() => onToggleChecklist(item.id)}
              />
              <span class="checklist__text">{item.text}</span>
              <button
                type="button"
                class="checklist__remove"
                aria-label={t.kanban.editor.removeItemAria(item.text)}
                title={t.kanban.editor.removeItemTitle}
                onclick={() => onRemoveChecklist(item.id)}
              >
                <Icon name="x" size={12} />
              </button>
            </li>
          {/each}
        </ul>
      {/if}

      <form class="checklist__add" onsubmit={addChecklistItem}>
        <input
          bind:this={checklistInput}
          class="field__input"
          type="text"
          placeholder={t.kanban.editor.addItemPlaceholder}
          aria-label={t.kanban.editor.newItemAria}
          bind:value={newItemText}
        />
        <button type="submit" class="button button--small" disabled={newItemText.trim().length === 0}>
          <Icon name="plus" size={12} />
          {t.kanban.editor.add}
        </button>
      </form>
    </section>

    <section class="field" aria-labelledby="tags-title">
      <span id="tags-title" class="field__label">{t.kanban.editor.tagsLabel}</span>
      {#if card.tags.length > 0}
        <div class="tags">
          {#each card.tags as tag (tag)}
            <span class="tag-chip">
              #{tag}
              <button
                type="button"
                class="tag-chip__remove"
                aria-label={t.kanban.editor.removeTagAria(tag)}
                title={t.kanban.editor.removeTagTitle}
                onclick={() => removeTag(tag)}
              >
                <Icon name="x" size={11} />
              </button>
            </span>
          {/each}
        </div>
      {/if}
      <input
        class="field__input"
        type="text"
        placeholder={t.kanban.editor.addTagPlaceholder}
        aria-label={t.kanban.editor.addTagAria}
        bind:value={tagDraft}
        onkeydown={handleTagKeydown}
        oninput={() => (tagError = null)}
        onblur={addTag}
      />
      {#if tagError}
        <p class="field__error" role="alert">{tagError}</p>
      {:else}
        <p class="field__hint">{t.kanban.editor.tagsHint}</p>
      {/if}
    </section>

    <section class="field" aria-labelledby="color-title">
      <span id="color-title" class="field__label">{t.kanban.editor.colorLabel}</span>
      <div class="color-picker" role="radiogroup" aria-labelledby="color-title">
        <label class="color-option" class:color-option--selected={selectedColor === null}>
          <input
            class="color-option__input"
            type="radio"
            name="card-color"
            value=""
            checked={selectedColor === null}
            onchange={() => onPatch({ color: null })}
          />
          <span
            class="color-option__swatch color-option__swatch--none"
            aria-hidden="true"
          ></span>
          <span class="color-option__label">{t.kanban.editor.colorNone}</span>
        </label>
        {#each CARD_COLOR_IDS as colorId (colorId)}
          {@const palette = CARD_COLOR_PALETTES[colorId]}
          <label class="color-option" class:color-option--selected={selectedColor === colorId}>
            <input
              class="color-option__input"
              type="radio"
              name="card-color"
              value={colorId}
              checked={selectedColor === colorId}
              onchange={() => onPatch({ color: colorId })}
            />
            <span
              class="color-option__swatch"
              style:background={palette.bg}
              style:border-color={palette.border}
              aria-hidden="true"
            ></span>
            <span class="color-option__label">{t.kanban.editor.colorNames[colorId]}</span>
          </label>
        {/each}
      </div>
    </section>

    <div class="grid">
      <label class="field">
        <span class="field__label">{t.kanban.editor.dueDateLabel}</span>
        <input
          class="field__input"
          type="date"
          value={card.dueDate ?? ''}
          onchange={handleDueDateChange}
        />
      </label>

      <label class="field">
        <span class="field__label">{t.kanban.editor.columnLabel}</span>
        <select
          class="field__input"
          value={currentColumnId ?? ''}
          onchange={handleColumnChange}
        >
          {#if currentColumnId === null}
            <option value="">{t.kanban.editor.noColumn}</option>
          {/if}
          {#each columns as column (column.id)}
            <option value={column.id}>{column.title}</option>
          {/each}
        </select>
      </label>
    </div>

    <section class="field" aria-labelledby="linked-note-title">
      <span id="linked-note-title" class="field__label">{t.kanban.editor.linkedNoteLabel}</span>
      <div class="linked">
        <select
          class="field__input"
          value={card.linkedNote ?? ''}
          onchange={handleLinkedNoteChange}
        >
          <option value="">{t.kanban.editor.noLinkedNote}</option>
          {#if linkedNoteMissing && card.linkedNote}
            <option value={card.linkedNote}>{t.kanban.editor.linkedMissing(card.linkedNote)}</option>
          {/if}
          {#each notes as note (note.path)}
            <option value={note.path}>{note.title} · {note.path}</option>
          {/each}
        </select>
        <button
          type="button"
          class="button button--small"
          disabled={!card.linkedNote}
          title={card.linkedNote ? t.kanban.card.openTitle(card.linkedNote) : t.kanban.editor.chooseNoteTitle}
          onclick={() => {
            if (card.linkedNote) {
              onOpenLinkedNote(card.linkedNote);
            }
          }}
        >
          <Icon name="link" size={12} />
          {t.kanban.editor.open}
        </button>
      </div>
    </section>

    <footer class="editor__footer">
      <div class="editor__delete">
        {#if confirmDelete}
          <span class="editor__confirm-text">{t.kanban.editor.confirmDeleteQuestion}</span>
          <button
            type="button"
            class="button button--small button--danger"
            onclick={() => {
              confirmDelete = false;
              onDelete();
            }}
          >
            {t.kanban.editor.confirmDelete}
          </button>
          <button type="button" class="button button--small" onclick={() => (confirmDelete = false)}>
            {t.common.cancel}
          </button>
        {:else}
          <button
            type="button"
            class="button button--small button--danger"
            onclick={() => (confirmDelete = true)}
          >
            <Icon name="trash" size={12} />
            {t.kanban.editor.deleteCard}
          </button>
        {/if}
      </div>

      <div class="editor__actions">
        <button
          type="button"
          class="button button--small"
          title={t.kanban.editor.focusTitle}
          onclick={onFocusCard}
        >
          <Icon name="timer" size={12} />
          {t.kanban.editor.focus}
        </button>
        <button type="button" class="button button--small button--primary" onclick={onClose}>
          {t.common.close}
        </button>
      </div>
    </footer>
  </div>
</Modal>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .field__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .field__label {
    color: var(--text-secondary);
    font-size: 0.7rem;
    font-weight: 620;
    letter-spacing: 0.02em;
  }

  .field__counter {
    color: var(--text-muted);
    font-size: 0.68rem;
    font-variant-numeric: tabular-nums;
  }

  .field__input,
  .field__textarea {
    width: 100%;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 0.8rem;
  }

  .field__input {
    height: 34px;
    padding: 0 9px;
  }

  .field__textarea {
    min-height: 112px;
    padding: 8px 9px;
    line-height: 1.5;
    resize: vertical;
    font-family: inherit;
  }

  .field__input:focus,
  .field__textarea:focus {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  .field__hint {
    color: var(--text-muted);
    font-size: 0.66rem;
    line-height: 1.45;
  }

  .field__error {
    color: var(--danger);
    font-size: 0.68rem;
    line-height: 1.45;
  }

  .preview__body {
    padding: 9px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-app);
    max-height: 150px;
    overflow-y: auto;
  }

  .checklist {
    display: flex;
    flex-direction: column;
    gap: 4px;
    list-style: none;
  }

  .checklist__item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 6px;
    border-radius: var(--radius-xs);
    background: var(--bg-input);
    font-size: 0.77rem;
  }

  .checklist__item input[type='checkbox'] {
    accent-color: var(--accent);
    flex: 0 0 auto;
  }

  .checklist__text {
    flex: 1 1 auto;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .checklist__item--done .checklist__text {
    color: var(--text-muted);
    text-decoration: line-through;
  }

  .checklist__remove {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-muted);
  }

  .checklist__remove:hover {
    background: var(--bg-hover);
    color: var(--danger);
  }

  .checklist__add {
    display: flex;
    gap: 6px;
  }

  .checklist__add .field__input {
    flex: 1 1 auto;
    min-width: 0;
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .tag-chip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px 3px 2px 7px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
    font-size: 0.7rem;
    font-weight: 560;
  }

  .tag-chip__remove {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: inherit;
    opacity: 0.75;
  }

  .tag-chip__remove:hover {
    background: var(--bg-hover);
    opacity: 1;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  .color-picker {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .color-option {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 9px 5px 6px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 0.7rem;
    font-weight: 570;
    cursor: pointer;
    transition:
      border-color var(--transition-fast),
      background-color var(--transition-fast),
      color var(--transition-fast);
  }

  .color-option:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .color-option--selected {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--text-primary);
  }

  .color-option:has(.color-option__input:focus-visible) {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  .color-option__input {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    opacity: 0;
    pointer-events: none;
  }

  .color-option__swatch {
    flex: 0 0 auto;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 1px solid var(--border-strong);
  }

  .color-option__swatch--none {
    background: repeating-linear-gradient(
      135deg,
      var(--border-strong) 0 2px,
      transparent 2px 4px
    );
    border-style: dashed;
  }

  .color-option__label {
    white-space: nowrap;
  }

  .linked {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .linked .field__input {
    flex: 1 1 auto;
    min-width: 0;
  }

  .button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: 34px;
    padding: 0 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 0.76rem;
    font-weight: 600;
    white-space: nowrap;
  }

  .button:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .button:disabled {
    opacity: 0.48;
    cursor: not-allowed;
  }

  .button--small {
    height: 30px;
    padding: 0 9px;
    font-size: 0.72rem;
  }

  .button--primary {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  .button--danger {
    border-color: color-mix(in srgb, var(--danger) 50%, transparent);
    background: color-mix(in srgb, var(--danger) 11%, transparent);
    color: var(--danger);
  }

  .editor__footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding-top: 14px;
    border-top: 1px solid var(--border-subtle);
  }

  .editor__delete,
  .editor__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .editor__confirm-text {
    color: var(--text-secondary);
    font-size: 0.72rem;
    font-weight: 560;
  }

  @media (max-width: 520px) {
    .grid {
      grid-template-columns: 1fr;
    }
  }
</style>
