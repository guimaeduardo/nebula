<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { IndexedFileKind } from '@nebula/core-indexer';
  import {
    composeFileNameForKind,
    composeFileNameForRename,
    fileSuffixForKind,
    splitFileNameForRename,
    type ProjectFileKind
  } from '@nebula/shared';
  import Icon from '#lib/components/Icon.svelte';
  import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
  import ContextMenu, { type ContextMenuItem } from '#lib/components/common/ContextMenu.svelte';
  import InlineFileNameEditor from '#lib/components/files/InlineFileNameEditor.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { buildFileTreeSections } from '#lib/workspace/fileTree.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  const workspace = getWorkspaceController();
  const t = $derived(i18n.catalog);
  const session = workspace.session;

  const KIND_ICON: Record<IndexedFileKind, 'note' | 'kanban' | 'board'> = {
    note: 'note',
    kanban: 'kanban',
    board: 'board'
  };

  const visibleFiles = $derived.by(() => {
    if (session.tagFilter === null) {
      return session.snapshot.files;
    }
    const tag = session.snapshot.tags.find((entry) => entry.tag === session.tagFilter);
    if (!tag) {
      return [];
    }
    const allowed = new Set(tag.filePaths);
    return session.snapshot.files.filter((file) => allowed.has(file.path));
  });

  const CREATE_SECTION: Record<ProjectFileKind, 'notas' | 'boards'> = {
    note: 'notas',
    kanban: 'boards',
    board: 'boards'
  };
  const SINGLE_CLICK_OPEN_DELAY_MS = 220;

  interface FileMenuState {
    x: number;
    y: number;
    path: string;
  }

  interface InlineEditorBase {
    id: number;
    error: string | null;
    busy: boolean;
  }

  type InlineEditorState =
    | (InlineEditorBase & { type: 'create'; kind: ProjectFileKind })
    | (InlineEditorBase & { type: 'rename'; path: string; kind: IndexedFileKind });

  interface DeleteTarget {
    path: string;
    error: string | null;
  }

  let menu = $state<FileMenuState | null>(null);
  let editor = $state<InlineEditorState | null>(null);
  let deleteTarget = $state<DeleteTarget | null>(null);
  let editorSequence = 0;
  let pendingOpenTimer: ReturnType<typeof setTimeout> | null = null;

  const allSections = $derived(buildFileTreeSections(visibleFiles));
  const createSectionKey = $derived(
    editor?.type === 'create' ? CREATE_SECTION[editor.kind] : null
  );
  const sections = $derived(
    allSections.filter(
      (section) => section.rows.length > 0 || section.key === createSectionKey
    )
  );

  const operationsBlocked = $derived(
    session.status !== 'ready' ||
      session.creatingKind !== null ||
      session.noteActionBusy !== null ||
      session.fileOperationBusy !== null
  );

  const menuItems = $derived.by((): ContextMenuItem[] => {
    const current = menu;
    if (current === null) {
      return [];
    }
    const file = session.snapshot.files.find((entry) => entry.path === current.path);
    if (!file) {
      return [];
    }
    const fileName = baseFileName(current.path);
    return [
      {
        id: 'rename',
        label: t.fileTree.rename,
        description: fileName,
        disabled: operationsBlocked,
        onSelect: () => beginRename(file.path, file.kind)
      },
      {
        id: 'delete',
        label: t.common.delete,
        description: t.fileTree.deleteDescription,
        danger: true,
        separatorBefore: true,
        disabled: operationsBlocked,
        onSelect: () => beginDelete(file.path)
      }
    ];
  });

  const deleteMessage = $derived(
    deleteTarget === null
      ? ''
      : t.fileTree.deleteMessage(baseFileName(deleteTarget.path))
  );

  function baseFileName(path: string): string {
    const slash = path.lastIndexOf('/');
    return slash === -1 ? path : path.slice(slash + 1);
  }

  function fileLabel(kind: IndexedFileKind, path: string, title: string): string {
    if (kind !== 'note') {
      return title;
    }
    const fileName = baseFileName(path);
    return fileName.toLowerCase().endsWith('.md') ? fileName.slice(0, -3) : fileName;
  }

  function clearPendingOpen(): void {
    if (pendingOpenTimer !== null) {
      clearTimeout(pendingOpenTimer);
      pendingOpenTimer = null;
    }
  }

  function cancelEditor(): void {
    if (editor !== null && !editor.busy) {
      editor = null;
    }
  }

  function clearEditorError(): void {
    if (editor !== null && editor.error !== null) {
      editor = { ...editor, error: null };
    }
  }

  function openMenuAt(x: number, y: number, path: string): void {
    if (editor?.busy) {
      return;
    }
    clearPendingOpen();
    cancelEditor();
    menu = { x, y, path };
  }

  function closeMenu(): void {
    menu = null;
  }

  function handleContextMenu(event: MouseEvent, path: string): void {
    event.preventDefault();
    event.stopPropagation();
    openMenuAt(event.clientX, event.clientY, path);
  }

  function handleRowKeydown(event: KeyboardEvent, path: string): void {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) {
      return;
    }
    event.preventDefault();
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    openMenuAt(rect.left + 8, rect.bottom + 4, path);
  }

  export function beginCreate(kind: ProjectFileKind): void {
    if (operationsBlocked || editor?.busy) {
      return;
    }
    clearPendingOpen();
    menu = null;
    editor = {
      id: ++editorSequence,
      type: 'create',
      kind,
      error: null,
      busy: false
    };
  }

  function beginRename(path: string, kind: IndexedFileKind): void {
    if (operationsBlocked || editor?.busy) {
      return;
    }
    clearPendingOpen();
    menu = null;
    editor = {
      id: ++editorSequence,
      type: 'rename',
      path,
      kind,
      error: null,
      busy: false
    };
  }

  function beginDelete(path: string): void {
    if (editor?.busy) {
      return;
    }
    clearPendingOpen();
    cancelEditor();
    menu = null;
    deleteTarget = { path, error: null };
  }

  function handleRowClick(event: MouseEvent, path: string): void {
    if (event.button !== 0 || event.detail > 1 || editor?.busy) {
      return;
    }
    if (event.detail === 0) {
      clearPendingOpen();
      cancelEditor();
      void openFile(path);
      return;
    }
    clearPendingOpen();
    pendingOpenTimer = setTimeout(() => {
      pendingOpenTimer = null;
      if (editor?.busy) {
        return;
      }
      cancelEditor();
      void openFile(path);
    }, SINGLE_CLICK_OPEN_DELAY_MS);
  }

  function handleRowDoubleClick(
    event: MouseEvent,
    path: string,
    kind: IndexedFileKind
  ): void {
    if (event.button !== 0) {
      return;
    }
    clearPendingOpen();
    event.preventDefault();
    beginRename(path, kind);
  }

  async function confirmCreate(baseName: string): Promise<void> {
    const target = editor;
    if (target === null || target.type !== 'create' || target.busy) {
      return;
    }
    editor = { ...target, error: null, busy: true };
    const result = await session.createFile(target.kind, baseName);
    if (editor === null || editor.id !== target.id) {
      return;
    }
    if (result.ok) {
      editor = null;
    } else {
      editor = { ...target, error: result.message, busy: false };
    }
  }

  async function confirmRename(baseName: string): Promise<void> {
    const target = editor;
    if (target === null || target.type !== 'rename' || target.busy) {
      return;
    }
    editor = { ...target, error: null, busy: true };
    const result = await session.renameFile(target.path, baseName);
    if (editor === null || editor.id !== target.id) {
      return;
    }
    if (result.ok) {
      editor = null;
    } else {
      editor = { ...target, error: result.message, busy: false };
    }
  }

  function cancelDelete(): void {
    if (session.fileOperationBusy === null) {
      deleteTarget = null;
    }
  }

  async function confirmDelete(): Promise<void> {
    const target = deleteTarget;
    if (target === null) {
      return;
    }
    deleteTarget = { ...target, error: null };
    const result = await session.deleteFile(target.path);
    if (deleteTarget === null || deleteTarget.path !== target.path) {
      return;
    }
    if (result.ok) {
      deleteTarget = null;
    } else {
      deleteTarget = { ...target, error: result.message };
    }
  }

  function renameInitialValue(path: string, kind: IndexedFileKind): string {
    const fileName = baseFileName(path);
    return splitFileNameForRename(fileName, kind)?.baseName ?? fileName;
  }

  function renameSuffix(path: string, kind: IndexedFileKind): string {
    return splitFileNameForRename(baseFileName(path), kind)?.suffix ?? '';
  }

  function composeRename(path: string, kind: IndexedFileKind, baseName: string): string | null {
    const parts = splitFileNameForRename(baseFileName(path), kind);
    return parts === null ? null : composeFileNameForRename(parts, baseName);
  }

  async function openFile(path: string): Promise<void> {
    await session.selectFile(path);
  }

  onDestroy(clearPendingOpen);
</script>

<div class="file-tree">
  {#if session.tagFilter !== null}
    <div class="filter-chip">
      <span class="filter-chip__label">
        <Icon name="hash" size={13} />
        {session.tagFilter}
      </span>
      <button
        type="button"
        class="filter-chip__clear"
        aria-label={t.fileTree.clearTagFilter(session.tagFilter)}
        title={t.fileTree.clearFilter}
        onclick={() => session.clearTagFilter()}
      >
        <Icon name="x" size={13} />
      </button>
    </div>
  {/if}

  {#if sections.length > 0}
    <nav class="roots" aria-label={t.fileTree.rootsAria}>
      {#each sections as section (section.key)}
        <div class="root">
          <div class="root__header">
            <Icon name="folder" size={14} />
            <span>{section.label}/</span>
          </div>

          <ul class="rows">
            {#if editor?.type === 'create' && section.key === CREATE_SECTION[editor.kind]}
              {@const createEditor = editor}
              {#key createEditor.id}
                <li>
                  <div class="row row--file row--editing" style="--depth:0">
                    <span
                      class="row__icon row__icon--{createEditor.kind}"
                      aria-hidden="true"
                    >
                      <Icon name={KIND_ICON[createEditor.kind]} size={14} />
                    </span>
                    <InlineFileNameEditor
                      initialValue=""
                      suffix={fileSuffixForKind(createEditor.kind)}
                      label={t.fileTree.createInputLabel(
                        t.leftSidebar.quickActions[createEditor.kind]
                      )}
                      busy={createEditor.busy}
                      error={createEditor.error}
                      compose={(value) => composeFileNameForKind(createEditor.kind, value)}
                      onConfirm={(value) => void confirmCreate(value)}
                      onCancel={cancelEditor}
                      onInput={clearEditorError}
                    />
                  </div>
                </li>
              {/key}
            {/if}

            {#each section.rows as row (row.path)}
              <li>
                {#if row.type === 'folder'}
                  <div class="row row--folder" style={`--depth:${row.depth}`}>
                    <span class="row__chevron" aria-hidden="true">›</span>
                    <Icon name="folder" size={14} />
                    <span class="row__label">{row.name}</span>
                  </div>
                {:else if editor?.type === 'rename' && editor.path === row.path}
                  {@const renameEditor = editor}
                  {#key renameEditor.id}
                    <div
                      class="row row--file row--editing"
                      class:row--selected={session.selectedPath === row.path}
                      style={`--depth:${row.depth}`}
                    >
                      <span class="row__icon row__icon--{row.kind}" aria-hidden="true">
                        <Icon name={KIND_ICON[row.kind]} size={14} />
                      </span>
                      <InlineFileNameEditor
                        initialValue={renameInitialValue(row.path, row.kind)}
                        suffix={renameSuffix(row.path, row.kind)}
                        label={t.fileTree.renameInputLabel(
                          fileLabel(row.kind, row.path, row.file.title)
                        )}
                        busy={renameEditor.busy}
                        error={renameEditor.error}
                        compose={(value) => composeRename(row.path, row.kind, value)}
                        onConfirm={(value) => void confirmRename(value)}
                        onCancel={cancelEditor}
                        onInput={clearEditorError}
                      />
                    </div>
                  {/key}
                {:else}
                  <button
                    type="button"
                    class="row row--file"
                    class:row--selected={session.selectedPath === row.path}
                    style={`--depth:${row.depth}`}
                    aria-current={session.selectedPath === row.path ? 'true' : undefined}
                    title={menu === null && editor === null ? row.file.path : undefined}
                    onclick={(event) => handleRowClick(event, row.path)}
                    ondblclick={(event) => handleRowDoubleClick(event, row.path, row.kind)}
                    oncontextmenu={(event) => handleContextMenu(event, row.path)}
                    onkeydown={(event) => handleRowKeydown(event, row.path)}
                  >
                    <span class="row__icon row__icon--{row.kind}" aria-hidden="true">
                      <Icon name={KIND_ICON[row.kind]} size={14} />
                    </span>
                    <span class="row__label">{fileLabel(row.kind, row.path, row.file.title)}</span>
                    {#if row.file.issue}
                      <span class="row__warning" title={row.file.issue.message}>
                        <Icon name="warning" size={13} />
                      </span>
                    {/if}
                  </button>
                {/if}
              </li>
            {/each}
          </ul>
        </div>
      {/each}
    </nav>
  {:else if session.snapshot.files.length === 0}
    <div class="empty-panel">
      <span class="empty-panel__icon"><Icon name="folder" size={18} /></span>
      <p class="empty-panel__title">{t.fileTree.emptyTitle}</p>
      <p class="empty-panel__text">{t.fileTree.emptyText}</p>
    </div>
  {:else}
    <div class="empty-panel">
      <span class="empty-panel__icon"><Icon name="hash" size={18} /></span>
      <p class="empty-panel__title">{t.fileTree.tagEmptyTitle}</p>
      <p class="empty-panel__text">{t.fileTree.tagEmptyText}</p>
    </div>
  {/if}
</div>

{#if menu}
  {#key `${menu.path}:${menu.x}:${menu.y}`}
    <ContextMenu
      x={menu.x}
      y={menu.y}
      items={menuItems}
      ariaLabel={t.fileTree.menuAria}
      onClose={closeMenu}
    />
  {/key}
{/if}

{#if deleteTarget}
  <ConfirmDialog
    title={t.fileTree.deleteDialogTitle}
    message={deleteMessage}
    confirmLabel={t.common.delete}
    danger
    busy={session.fileOperationBusy === 'delete'}
    error={deleteTarget.error}
    onConfirm={() => void confirmDelete()}
    onCancel={cancelDelete}
  />
{/if}

<style>
  .file-tree {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }

  .filter-chip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 5px 6px 5px 10px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
    font-size: 0.75rem;
    font-weight: 600;
  }

  .filter-chip__label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .filter-chip__clear {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: inherit;
  }

  .filter-chip__clear:hover {
    background: var(--bg-hover);
  }

  .roots {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .root {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .root__header {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 6px;
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.7rem;
    font-weight: 600;
  }

  .rows {
    display: flex;
    flex-direction: column;
    gap: 1px;
    list-style: none;
  }

  .row {
    width: 100%;
    min-height: 29px;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 7px 4px calc(7px + var(--depth, 0) * 13px);
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-secondary);
    font-size: 0.78rem;
    text-align: left;
  }

  .row--folder {
    color: var(--text-muted);
    font-size: 0.75rem;
  }

  .row__chevron {
    width: 8px;
    color: var(--text-muted);
    font-size: 0.72rem;
    line-height: 1;
  }

  .row--file {
    transition: background var(--transition-fast);
  }

  .row--file:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .row--selected {
    background: var(--bg-accent-soft);
    color: var(--text-primary);
  }

  .row--editing,
  .row--editing:hover {
    align-items: flex-start;
    padding-top: 3px;
    padding-bottom: 3px;
    background: var(--bg-accent-soft);
    color: var(--text-primary);
  }

  .row--editing .row__icon {
    margin-top: 6px;
  }

  .row__icon {
    flex: 0 0 auto;
    display: inline-flex;
  }

  .row__icon--note {
    color: var(--accent);
  }

  .row__icon--kanban {
    color: var(--pomodoro);
  }

  .row__icon--board {
    color: var(--success);
  }

  .row__label {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row__warning {
    flex: 0 0 auto;
    display: inline-flex;
    color: var(--warning);
  }

  .empty-panel {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    padding: 14px;
    border-radius: var(--radius-md);
    border: 1px dashed var(--border-strong);
  }

  .empty-panel__icon {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    margin-bottom: 6px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-muted);
  }

  .empty-panel__title {
    font-size: 0.8rem;
    font-weight: 620;
    color: var(--text-secondary);
  }

  .empty-panel__text {
    color: var(--text-muted);
    font-size: 0.75rem;
    line-height: 1.55;
  }

</style>
