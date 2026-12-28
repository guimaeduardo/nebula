<script lang="ts">
  import { onDestroy, type Snippet } from 'svelte';
  import {
    addCard,
    addChecklistItem,
    addColumn,
    applyKanbanMutation,
    deleteCard,
    deleteColumn,
    moveCard,
    moveColumn,
    parseKanbanFile,
    removeChecklistItem,
    renameColumn,
    toggleChecklistItem,
    updateCard,
    type KanbanCardPatch,
    type KanbanFile
  } from '@nebula/shared';
  import Icon from '#lib/components/Icon.svelte';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { resolveCardColor } from '#lib/themes/cardColors.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import KanbanCardEditor from './KanbanCardEditor.svelte';
  import KanbanColumnView from './KanbanColumn.svelte';
  import KanbanConfirmDialog from './KanbanConfirmDialog.svelte';
  import { KanbanDragController } from './kanbanDrag.svelte.ts';

  interface Notice {
    tone: 'info' | 'error';
    text: string;
  }

  interface Props {
    headerAction?: Snippet;
  }

  let { headerAction }: Props = $props();

  const workspace = getWorkspaceController();
  const session = workspace.session;
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);
  const drag = new KanbanDragController();

  const currentPath = $derived(session.selectedPath);
  const selectedFile = $derived(session.selectedFile);

  const rawContent = $derived.by(() => {
    // O snapshot é reassinado a cada upsert do índice; ler aqui mantém o board reativo.
    void session.snapshot;
    const path = currentPath;
    return path === null ? null : session.getSourceContent(path);
  });

  const kanban = $derived.by((): KanbanFile | null => {
    const raw = rawContent;
    if (raw === null) {
      return null;
    }
    try {
      return parseKanbanFile(JSON.parse(raw));
    } catch {
      return null;
    }
  });

  const resolvedColumns = $derived.by(() => {
    const model = kanban;
    if (model === null) {
      return [];
    }
    return model.columns.map((column) => {
      const seen = new Set<string>();
      const cards = column.cardIds.flatMap((id) => {
        if (seen.has(id)) {
          return [];
        }
        seen.add(id);
        const card = model.cards[id];
        return card === undefined ? [] : [card];
      });
      return { column, cards };
    });
  });

  const noteOptions = $derived.by(() =>
    session.snapshot.files
      .filter((file) => file.kind === 'note')
      .map((file) => ({ path: file.path, title: file.title }))
      .sort((a, b) => a.title.localeCompare(b.title, locale, { sensitivity: 'base' }))
  );
  const completionTags = $derived(session.snapshot.tags.map((entry) => entry.tag));

  let notice = $state<Notice | null>(null);
  let noticeTimer: ReturnType<typeof setTimeout> | null = null;
  let editingCardId = $state<string | null>(null);
  let renamingColumnId = $state<string | null>(null);
  let pendingDeleteColumn = $state<{ id: string; title: string; cardCount: number } | null>(null);

  const editingCard = $derived(
    editingCardId !== null && kanban !== null ? (kanban.cards[editingCardId] ?? null) : null
  );

  const editingColumnId = $derived.by(() => {
    const cardId = editingCardId;
    const model = kanban;
    if (cardId === null || model === null) {
      return null;
    }
    return model.columns.find((column) => column.cardIds.includes(cardId))?.id ?? null;
  });

  const draggingCardId = $derived(
    drag.active && drag.source?.kind === 'card' ? drag.source.cardId : null
  );

  const dragPreviewColor = $derived(
    drag.preview === null ? null : resolveCardColor(drag.preview.color)
  );

  const dropColumnEnd = $derived(
    drag.active &&
      drag.source?.kind === 'column' &&
      drag.target?.kind === 'column' &&
      drag.target.beforeColumnId === null
  );

  const saveLabel = $derived(
    session.saveStatus === 'saving'
      ? t.common.saveSaving
      : session.saveStatus === 'saved'
        ? t.common.saveSaved
        : session.saveStatus === 'error'
          ? t.common.saveNotSaved
          : t.common.saveIdle
  );

  $effect(() => {
    if (editingCardId !== null && editingCard === null) {
      editingCardId = null;
    }
  });

  $effect(() => {
    const pending = session.pendingCardId;
    const model = kanban;
    if (pending === null || model === null) {
      return;
    }
    if (model.cards[pending] !== undefined) {
      editingCardId = pending;
    }
    session.clearPendingCard();
  });

  onDestroy(() => {
    clearNoticeTimer();
    drag.cancel();
    void session.flushPendingSave();
  });

  function clearNoticeTimer(): void {
    if (noticeTimer !== null) {
      clearTimeout(noticeTimer);
      noticeTimer = null;
    }
  }

  function showNotice(text: string, tone: Notice['tone'] = 'error'): void {
    clearNoticeTimer();
    notice = { tone, text };
    if (tone === 'info') {
      noticeTimer = setTimeout(() => {
        notice = null;
        noticeTimer = null;
      }, 6500);
    }
  }

  function commit(mutate: (model: KanbanFile) => KanbanFile): boolean {
    const path = currentPath;
    if (path === null) {
      return false;
    }
    const raw = session.getSourceContent(path);
    if (raw === null) {
      showNotice(t.kanban.contentUnavailable);
      return false;
    }
    const next = applyKanbanMutation(raw, mutate);
    if (next === null) {
      showNotice(t.kanban.updateUnsafe);
      return false;
    }
    if (!session.editKanban(path, next)) {
      showNotice(t.kanban.updateFailed);
      return false;
    }
    return true;
  }

  function handleAddColumn(): void {
    const created: { columnId: string | null } = { columnId: null };
    const ok = commit((model) => {
      const added = addColumn(model, t.kanban.newColumn);
      if (added === null) {
        return model;
      }
      created.columnId = added.columnId;
      return added.kanban;
    });
    if (ok && created.columnId !== null) {
      renamingColumnId = created.columnId;
    }
  }

  function handleStartRename(columnId: string): void {
    renamingColumnId = columnId;
  }

  function handleCommitRename(columnId: string, title: string): void {
    renamingColumnId = null;
    commit((model) => renameColumn(model, columnId, title));
  }

  function handleCancelRename(): void {
    renamingColumnId = null;
  }

  function handleMoveColumn(columnId: string, direction: -1 | 1): void {
    commit((model) => {
      const index = model.columns.findIndex((column) => column.id === columnId);
      const target = index + direction;
      if (index === -1 || target < 0 || target >= model.columns.length) {
        return model;
      }
      const beforeColumnId =
        direction === -1
          ? (model.columns[index - 1]?.id ?? null)
          : (model.columns[index + 2]?.id ?? null);
      return moveColumn(model, columnId, beforeColumnId);
    });
  }

  function handleDeleteColumn(columnId: string): void {
    const model = kanban;
    if (model === null) {
      return;
    }
    const column = model.columns.find((entry) => entry.id === columnId);
    if (column === undefined) {
      return;
    }
    const cardCount = new Set(
      column.cardIds.filter((id) => model.cards[id] !== undefined)
    ).size;
    if (cardCount > 0) {
      pendingDeleteColumn = { id: columnId, title: column.title, cardCount };
      return;
    }
    commit((current) => deleteColumn(current, columnId));
  }

  function confirmDeleteColumn(): void {
    const pending = pendingDeleteColumn;
    pendingDeleteColumn = null;
    if (pending !== null) {
      commit((current) => deleteColumn(current, pending.id));
    }
  }

  function handleAddCard(columnId: string, title: string): void {
    commit((model) => addCard(model, columnId, title)?.kanban ?? model);
  }

  function handleCardPatch(cardId: string, patch: KanbanCardPatch): void {
    commit((model) => updateCard(model, cardId, patch));
  }

  function handleAddChecklist(cardId: string, text: string): void {
    commit((model) => addChecklistItem(model, cardId, text)?.kanban ?? model);
  }

  function handleToggleChecklist(cardId: string, itemId: string): void {
    commit((model) => toggleChecklistItem(model, cardId, itemId));
  }

  function handleRemoveChecklist(cardId: string, itemId: string): void {
    commit((model) => removeChecklistItem(model, cardId, itemId));
  }

  function handleMoveCardToColumn(cardId: string, columnId: string): void {
    commit((model) => moveCard(model, cardId, columnId, null));
  }

  function handleDeleteCard(cardId: string): void {
    if (commit((model) => deleteCard(model, cardId))) {
      editingCardId = null;
    }
  }

  function handleOpenCard(cardId: string): void {
    editingCardId = cardId;
  }

  async function handleOpenWikilink(target: string): Promise<void> {
    const result = await session.openWikilink(target);
    if (!result.ok) {
      showNotice(result.message);
    }
  }

  async function handleOpenLinkedNote(path: string): Promise<void> {
    if (path.length === 0) {
      return;
    }
    const exists = session.snapshot.files.some((file) => file.path === path);
    if (!exists) {
      showNotice(t.kanban.linkedNoteMissing(path));
      return;
    }
    const opened = await session.selectFile(path);
    if (!opened) {
      showNotice(session.saveError ?? t.kanban.openLinkedFailed);
    }
  }

  function handleFocusCard(cardId: string): void {
    const path = currentPath;
    const project = workspace.activeProject;
    const card = kanban?.cards[cardId];
    if (path === null || project === null || card === undefined) {
      return;
    }
    const result = workspace.pomodoro.focusTask({
      kind: 'kanban-card',
      projectSlug: project.slug,
      path,
      cardId: card.id,
      label: card.title
    });
    if (result === 'busy') {
      showNotice(t.kanban.pomodoroBusy, 'info');
      return;
    }
    editingCardId = null;
  }

  function handleCardDragStart(event: PointerEvent, cardId: string, columnId: string): void {
    const handle = event.currentTarget;
    if (!(handle instanceof HTMLElement)) {
      return;
    }
    const cardEl = handle.closest<HTMLElement>('[data-kanban-card]');
    const card = kanban?.cards[cardId];
    if (cardEl === null || card === undefined) {
      return;
    }
    const rect = cardEl.getBoundingClientRect();
    drag.begin(
      event,
      { kind: 'card', cardId, columnId },
      cardEl,
      { title: card.title, width: rect.width, height: rect.height, color: card.color ?? null },
      (source, target) => {
        if (source.kind !== 'card' || target.kind !== 'card') {
          return;
        }
        commit((model) =>
          moveCard(model, source.cardId, target.columnId, target.beforeCardId)
        );
      }
    );
  }

  function handleColumnDragStart(event: PointerEvent, columnId: string): void {
    const handle = event.currentTarget;
    if (!(handle instanceof HTMLElement)) {
      return;
    }
    const columnEl = handle.closest<HTMLElement>('[data-kanban-column]');
    const column = kanban?.columns.find((entry) => entry.id === columnId);
    if (columnEl === null || column === undefined) {
      return;
    }
    const rect = columnEl.getBoundingClientRect();
    drag.begin(
      event,
      { kind: 'column', columnId },
      columnEl,
      { title: column.title, width: rect.width, height: 44 },
      (source, target) => {
        if (source.kind !== 'column' || target.kind !== 'column') {
          return;
        }
        commit((model) => moveColumn(model, source.columnId, target.beforeColumnId));
      }
    );
  }
</script>

{#if kanban === null}
  <section class="kanban-invalid" aria-labelledby="kanban-invalid-title">
    <div class="kanban-invalid__card">
      <span class="kanban-invalid__icon"><Icon name="warning" size={24} /></span>
      <p class="kanban-invalid__eyebrow">{t.kanban.label}</p>
      <h1 id="kanban-invalid-title" class="kanban-invalid__title">
        {selectedFile?.title ?? t.kanban.unavailable}
      </h1>
      <p class="kanban-invalid__text">
        {selectedFile?.issue?.message ??
          (rawContent === null
            ? t.kanban.contentUnavailableSession
            : t.kanban.invalidFile)}
      </p>
      {#if selectedFile?.path}
        <code class="kanban-invalid__path">{selectedFile.path}</code>
      {/if}
      <button type="button" class="kanban-invalid__button" onclick={() => void session.refresh()}>
        {t.common.tryAgain}
      </button>
    </div>
  </section>
{:else}
  <div class="kanban" class:kanban--dragging={drag.active}>
    <header class="kanban__header">
      {@render headerAction?.()}
      <span class="kanban__icon" aria-hidden="true"><Icon name="kanban" size={17} /></span>
      <div class="kanban__meta">
        <strong class="kanban__title">{kanban.title}</strong>
        <span class="kanban__path">{selectedFile?.path ?? ''}</span>
      </div>
      <span class="save-state save-state--{session.saveStatus}" role="status" aria-live="polite">
        <span class="save-state__dot" aria-hidden="true"></span>
        {saveLabel}
      </span>
    </header>

    {#if session.saveError}
      <div class="kanban__error" role="alert">
        <span>{session.saveError}</span>
        <button type="button" onclick={() => void session.flushPendingSave()}>
          {t.common.tryAgain}
        </button>
      </div>
    {/if}

    {#if notice}
      <div
        class="kanban__notice kanban__notice--{notice.tone}"
        role={notice.tone === 'error' ? 'alert' : 'status'}
      >
        <span>{notice.text}</span>
        <button
          type="button"
          aria-label={t.common.closeNotice}
          title={t.common.closeNotice}
          onclick={() => {
            clearNoticeTimer();
            notice = null;
          }}
        >
          <Icon name="x" size={13} />
        </button>
      </div>
    {/if}

    <div class="kanban__surface" data-kanban-board>
      <div class="kanban__columns">
        {#each resolvedColumns as entry, index (entry.column.id)}
          <KanbanColumnView
            column={entry.column}
            cards={entry.cards}
            {index}
            totalColumns={resolvedColumns.length}
            renaming={renamingColumnId === entry.column.id}
            draggedColumn={drag.active &&
              drag.source?.kind === 'column' &&
              drag.source.columnId === entry.column.id}
            {draggingCardId}
            dropTarget={drag.active ? drag.target : null}
            columnDropBefore={drag.active &&
              drag.source?.kind === 'column' &&
              drag.target?.kind === 'column' &&
              drag.target.beforeColumnId === entry.column.id}
            columnDropEnd={dropColumnEnd && index === resolvedColumns.length - 1}
            onStartRename={handleStartRename}
            onCommitRename={handleCommitRename}
            onCancelRename={handleCancelRename}
            onMoveColumn={handleMoveColumn}
            onDeleteColumn={handleDeleteColumn}
            onAddCard={handleAddCard}
            onOpenCard={handleOpenCard}
            onOpenLinkedNote={handleOpenLinkedNote}
            onOpenWikilink={handleOpenWikilink}
            onCardDragStart={handleCardDragStart}
            onColumnDragStart={handleColumnDragStart}
          />
        {/each}

        <button type="button" class="kanban__add-column" onclick={handleAddColumn}>
          <Icon name="plus" size={15} />
          {t.kanban.newColumn}
        </button>
      </div>
    </div>

    <footer class="kanban__footer">
      <span>{t.kanban.footerHint}</span>
      <span class="kanban__footer-hint">{t.kanban.autoSaveHint}</span>
    </footer>

    {#if editingCard !== null && editingCardId !== null}
      {#key editingCardId}
        <KanbanCardEditor
          card={editingCard}
          columns={kanban.columns}
          currentColumnId={editingColumnId}
          notes={noteOptions}
          completionFiles={session.snapshot.files}
          completionTags={completionTags}
          currentPath={session.selectedPath}
          onPatch={(patch) => handleCardPatch(editingCard.id, patch)}
          onToggleChecklist={(itemId) => handleToggleChecklist(editingCard.id, itemId)}
          onAddChecklist={(text) => handleAddChecklist(editingCard.id, text)}
          onRemoveChecklist={(itemId) => handleRemoveChecklist(editingCard.id, itemId)}
          onMoveToColumn={(columnId) => handleMoveCardToColumn(editingCard.id, columnId)}
          onOpenLinkedNote={(path) => void handleOpenLinkedNote(path)}
          onOpenWikilink={(target) => void handleOpenWikilink(target)}
          onFocusCard={() => handleFocusCard(editingCard.id)}
          onDelete={() => handleDeleteCard(editingCard.id)}
          onClose={() => (editingCardId = null)}
        />
      {/key}
    {/if}

    {#if pendingDeleteColumn !== null}
      <KanbanConfirmDialog
        title={t.kanban.deleteColumnTitle}
        message={t.kanban.deleteColumnMessage(
          pendingDeleteColumn.title,
          pendingDeleteColumn.cardCount,
          formatNumber(pendingDeleteColumn.cardCount, locale)
        )}
        confirmLabel={t.kanban.deleteColumnConfirm}
        danger
        onConfirm={confirmDeleteColumn}
        onCancel={() => (pendingDeleteColumn = null)}
      />
    {/if}

    {#if drag.active && drag.preview !== null && drag.source !== null}
      <div
        class="drag-preview"
        class:drag-preview--column={drag.source.kind === 'column'}
        data-card-color={dragPreviewColor?.id}
        data-card-polarity={dragPreviewColor?.polarity}
        style:width={`${drag.preview.width}px`}
        style:height={drag.source.kind === 'card' ? `${drag.preview.height}px` : undefined}
        style:transform={`translate3d(${drag.previewX}px, ${drag.previewY}px, 0)`}
        aria-hidden="true"
      >
        <Icon name={drag.source.kind === 'column' ? 'kanban' : 'grip'} size={14} />
        <span class="drag-preview__title">{drag.preview.title}</span>
      </div>
    {/if}
  </div>
{/if}

<style>
  .kanban {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--bg-app);
  }

  .kanban--dragging {
    user-select: none;
    cursor: grabbing;
  }

  .kanban__header {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px clamp(16px, 3vw, 28px);
    border-bottom: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
  }

  .kanban__icon {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-accent-soft);
    color: var(--pomodoro);
  }

  .kanban__meta {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .kanban__title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-primary);
    font-size: 0.82rem;
    font-weight: 640;
  }

  .kanban__path {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.68rem;
  }

  .save-state {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 9px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-muted);
    font-size: 0.69rem;
    font-weight: 560;
    white-space: nowrap;
  }

  .save-state__dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--text-muted);
  }

  .save-state--saving {
    color: var(--warning);
  }

  .save-state--saving .save-state__dot {
    background: var(--warning);
  }

  .save-state--saved {
    color: var(--success);
  }

  .save-state--saved .save-state__dot {
    background: var(--success);
  }

  .save-state--error {
    color: var(--danger);
  }

  .save-state--error .save-state__dot {
    background: var(--danger);
  }

  .kanban__error,
  .kanban__notice {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px clamp(16px, 3vw, 28px);
    border-bottom: 1px solid;
    font-size: 0.76rem;
    line-height: 1.45;
  }

  .kanban__error {
    border-color: var(--danger);
    background: color-mix(in srgb, var(--danger) 10%, var(--bg-app));
    color: var(--danger);
  }

  .kanban__notice--info {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--text-secondary);
  }

  .kanban__notice--error {
    border-color: var(--warning);
    background: color-mix(in srgb, var(--warning) 9%, var(--bg-app));
    color: var(--warning);
  }

  .kanban__error button,
  .kanban__notice button {
    flex: 0 0 auto;
    display: inline-grid;
    place-items: center;
    min-width: 24px;
    height: 24px;
    padding: 4px 8px;
    border-radius: var(--radius-xs);
    border: 1px solid currentColor;
    background: transparent;
    color: inherit;
    font-size: 0.72rem;
    font-weight: 600;
  }

  .kanban__surface {
    flex: 1 1 auto;
    min-height: 0;
    overflow-x: auto;
    overflow-y: hidden;
  }

  .kanban__columns {
    display: flex;
    align-items: stretch;
    gap: 12px;
    height: 100%;
    min-width: max-content;
    padding: 14px clamp(14px, 3vw, 24px) 12px;
  }

  .kanban__add-column {
    flex: 0 0 auto;
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 38px;
    padding: 0 13px;
    border-radius: var(--radius-sm);
    border: 1px dashed var(--border-strong);
    background: transparent;
    color: var(--text-secondary);
    font-size: 0.75rem;
    font-weight: 570;
    transition:
      border-color var(--transition-fast),
      background-color var(--transition-fast),
      color var(--transition-fast);
  }

  .kanban__add-column:hover {
    border-color: var(--border-accent);
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .kanban__footer {
    flex: 0 0 auto;
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 8px clamp(16px, 3vw, 28px);
    border-top: 1px solid var(--border-subtle);
    color: var(--text-muted);
    font-size: 0.68rem;
  }

  .kanban__footer-hint {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .drag-preview {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 1100;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--card-border, var(--border-accent));
    background: var(--card-bg, var(--bg-elevated));
    color: var(--card-text, var(--text-primary));
    box-shadow: var(--shadow-md);
    font-size: 0.79rem;
    font-weight: 600;
    overflow: hidden;
    pointer-events: none;
    will-change: transform;
    user-select: none;
  }

  .drag-preview--column {
    height: 44px;
  }

  .drag-preview__title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .kanban-invalid {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    padding: clamp(28px, 6vw, 72px) clamp(20px, 5vw, 64px);
  }

  .kanban-invalid__card {
    display: flex;
    flex-direction: column;
    align-items: center;
    max-width: 520px;
    text-align: center;
  }

  .kanban-invalid__icon {
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    margin-bottom: 16px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--border-strong);
    background: color-mix(in srgb, var(--warning) 10%, transparent);
    color: var(--warning);
  }

  .kanban-invalid__eyebrow {
    margin-bottom: 8px;
    color: var(--warning);
    font-size: 0.68rem;
    font-weight: 650;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .kanban-invalid__title {
    font-size: clamp(1.3rem, 2.4vw, 1.7rem);
    font-weight: 680;
    line-height: 1.2;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
  }

  .kanban-invalid__text {
    margin-top: 10px;
    color: var(--text-secondary);
    font-size: 0.86rem;
    line-height: 1.6;
    text-wrap: pretty;
  }

  .kanban-invalid__path {
    margin-top: 8px;
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.72rem;
    overflow-wrap: anywhere;
  }

  .kanban-invalid__button {
    margin-top: 18px;
    height: 36px;
    padding: 0 14px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.82rem;
    font-weight: 600;
  }

  .kanban-invalid__button:hover {
    background: var(--bg-hover);
  }

  @media (max-width: 720px) {
    .kanban__footer-hint {
      display: none;
    }
  }
</style>
