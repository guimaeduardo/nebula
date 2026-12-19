<script lang="ts">
  import type { IndexedFileKind } from '@nebula/core-indexer';
  import Icon from '#lib/components/Icon.svelte';
  import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
  import ContextMenu, { type ContextMenuItem } from '#lib/components/common/ContextMenu.svelte';
  import RenameFileDialog from '#lib/components/files/RenameFileDialog.svelte';
  import { buildFileTreeSections } from '#lib/workspace/fileTree.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  const workspace = getWorkspaceController();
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

  const sections = $derived(
    buildFileTreeSections(visibleFiles).filter((section) => section.rows.length > 0)
  );

  interface FileMenuState {
    x: number;
    y: number;
    path: string;
  }

  interface RenameTarget {
    path: string;
    kind: IndexedFileKind;
    error: string | null;
  }

  interface DeleteTarget {
    path: string;
    error: string | null;
  }

  let menu = $state<FileMenuState | null>(null);
  let renameTarget = $state<RenameTarget | null>(null);
  let deleteTarget = $state<DeleteTarget | null>(null);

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
        label: 'Renomear',
        description: fileName,
        disabled: operationsBlocked,
        onSelect: () => beginRename(file.path, file.kind)
      },
      {
        id: 'delete',
        label: 'Excluir',
        description: 'Remover o arquivo permanentemente',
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
      : `Excluir “${baseFileName(deleteTarget.path)}” permanentemente? Esta ação não pode ser desfeita.`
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

  function openMenuAt(x: number, y: number, path: string): void {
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

  function beginRename(path: string, kind: IndexedFileKind): void {
    menu = null;
    renameTarget = { path, kind, error: null };
  }

  function beginDelete(path: string): void {
    menu = null;
    deleteTarget = { path, error: null };
  }

  function cancelRename(): void {
    if (session.fileOperationBusy === null) {
      renameTarget = null;
    }
  }

  function clearRenameError(): void {
    if (renameTarget !== null && renameTarget.error !== null) {
      renameTarget = { ...renameTarget, error: null };
    }
  }

  async function confirmRename(baseName: string): Promise<void> {
    const target = renameTarget;
    if (target === null) {
      return;
    }
    renameTarget = { ...target, error: null };
    const result = await session.renameFile(target.path, baseName);
    if (renameTarget === null || renameTarget.path !== target.path) {
      return;
    }
    if (result.ok) {
      renameTarget = null;
    } else {
      renameTarget = { ...target, error: result.message };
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

  async function openFile(path: string): Promise<void> {
    await session.selectFile(path);
  }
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
        aria-label={`Limpar filtro da tag ${session.tagFilter}`}
        title="Limpar filtro"
        onclick={() => session.clearTagFilter()}
      >
        <Icon name="x" size={13} />
      </button>
    </div>
  {/if}

  {#if session.snapshot.files.length === 0}
    <div class="empty-panel">
      <span class="empty-panel__icon"><Icon name="folder" size={18} /></span>
      <p class="empty-panel__title">Projecto vazio</p>
      <p class="empty-panel__text">
        Use <strong>+ Nota</strong>, <strong>+ Kanban</strong> ou <strong>+ Board</strong> para
        criar o primeiro ficheiro.
      </p>
    </div>
  {:else if sections.length === 0}
    <div class="empty-panel">
      <span class="empty-panel__icon"><Icon name="hash" size={18} /></span>
      <p class="empty-panel__title">Nenhum ficheiro com esta tag</p>
      <p class="empty-panel__text">Edite a nota ou limpe o filtro para ver todos os ficheiros.</p>
    </div>
  {:else}
    <nav class="roots" aria-label="Ficheiros do projecto">
      {#each sections as section (section.key)}
        <div class="root">
          <div class="root__header">
            <Icon name="folder" size={14} />
            <span>{section.label}/</span>
          </div>

          <ul class="rows">
            {#each section.rows as row (row.path)}
              <li>
                {#if row.type === 'folder'}
                  <div class="row row--folder" style={`--depth:${row.depth}`}>
                    <span class="row__chevron" aria-hidden="true">›</span>
                    <Icon name="folder" size={14} />
                    <span class="row__label">{row.name}</span>
                  </div>
                {:else}
                  <button
                    type="button"
                    class="row row--file"
                    class:row--selected={session.selectedPath === row.path}
                    style={`--depth:${row.depth}`}
                    aria-current={session.selectedPath === row.path ? 'true' : undefined}
                    title={row.file.path}
                    onclick={() => void openFile(row.path)}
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
  {/if}
</div>

{#if menu}
  {#key `${menu.path}:${menu.x}:${menu.y}`}
    <ContextMenu
      x={menu.x}
      y={menu.y}
      items={menuItems}
      ariaLabel="Ações do arquivo"
      onClose={closeMenu}
    />
  {/key}
{/if}

{#if renameTarget}
  {#key renameTarget.path}
    <RenameFileDialog
      path={renameTarget.path}
      kind={renameTarget.kind}
      busy={session.fileOperationBusy === 'rename'}
      error={renameTarget.error}
      onConfirm={confirmRename}
      onCancel={cancelRename}
      onInput={clearRenameError}
    />
  {/key}
{/if}

{#if deleteTarget}
  <ConfirmDialog
    title="Excluir arquivo"
    message={deleteMessage}
    confirmLabel="Excluir"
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

  .empty-panel__text strong {
    color: var(--text-secondary);
    font-weight: 600;
  }
</style>
