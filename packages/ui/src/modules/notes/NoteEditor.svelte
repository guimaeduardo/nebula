<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import type { EditorView } from '@codemirror/view';
  import Icon from '#lib/components/Icon.svelte';
  import { openExternalUrl } from '#lib/desktop/externalLinks.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import type { SelectionRange } from '#lib/workspace/projectSession.svelte.ts';
  import {
    extractSelectionAction,
    openWikilinkAction,
    sendToKanbanAction,
    type EditorNotice
  } from './actions';
  import {
    formatBold,
    formatExternalLink,
    formatHeading,
    formatItalic,
    formatTag,
    formatWikilink,
    tagFromSelection,
    wikilinkTargetFromSelection
  } from './editor/editing';
  import { createNoteEditor, replaceEditorContent, setEditorEditable } from './editor/setup';
  import NoteContextMenu, { type ContextMenuItem } from './NoteContextMenu.svelte';

  interface MenuState {
    x: number;
    y: number;
    selectionText: string;
  }

  interface Props {
    headerAction?: Snippet;
  }

  let { headerAction }: Props = $props();

  const workspace = getWorkspaceController();
  const session = workspace.session;
  const t = $derived(i18n.catalog);

  const notePath = session.selectedPath;
  const file = $derived(session.selectedFile);

  let host = $state<HTMLDivElement | null>(null);
  let view: EditorView | null = null;
  let alive = true;
  let menu = $state<MenuState | null>(null);
  let notice = $state<EditorNotice | null>(null);
  let noticeTimer: ReturnType<typeof setTimeout> | null = null;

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
    const locked = session.fileOperationBusy !== null;
    if (view !== null) {
      setEditorEditable(view, !locked);
    }
  });

  $effect(() => {
    const content = session.draftContent;
    if (view !== null && notePath !== null && session.selectedPath === notePath) {
      replaceEditorContent(view, content);
    }
  });

  const menuItems = $derived.by((): ContextMenuItem[] => {
    const currentMenu = menu;
    if (currentMenu === null) {
      return [];
    }

    // O snapshot é lido para que a disponibilidade do kanban seja reavaliada
    // quando o índice vivo muda.
    void session.snapshot;
    const kanban = session.getKanbanTargetInfo();
    const busy = session.noteActionBusy !== null;
    const text = currentMenu.selectionText;
    const canLink = wikilinkTargetFromSelection(text) !== null;
    const canExternalLink = text.trim().length > 0 && !/[\r\n]/.test(text);
    const canTag = tagFromSelection(text) !== null;
    const hasText = text.trim().length > 0;
    const busyReason = t.notes.busy;

    const kanbanDescription = busy
      ? busyReason
      : kanban.available
        ? t.notes.kanbanTarget(kanban.title ?? '', kanban.columnTitle ?? '')
        : kanban.reason;

    return [
      {
        id: 'bold',
        label: t.notes.bold,
        disabled: busy,
        onSelect: () => runFormat(formatBold)
      },
      {
        id: 'italic',
        label: t.notes.italic,
        disabled: busy,
        onSelect: () => runFormat(formatItalic)
      },
      {
        id: 'heading',
        label: t.notes.heading,
        description: t.notes.headingDescription,
        disabled: busy,
        actions: [
          {
            id: 'h1',
            label: 'H1',
            title: t.notes.h1Title,
            disabled: busy,
            onSelect: () => runFormat(formatHeading(1))
          },
          {
            id: 'h2',
            label: 'H2',
            title: t.notes.h2Title,
            disabled: busy,
            onSelect: () => runFormat(formatHeading(2))
          },
          {
            id: 'h3',
            label: 'H3',
            title: t.notes.h3Title,
            disabled: busy,
            onSelect: () => runFormat(formatHeading(3))
          }
        ]
      },
      {
        id: 'wikilink',
        label: t.notes.wikilinkLabel,
        separatorBefore: true,
        disabled: busy || !canLink,
        description: canLink ? undefined : t.notes.wikilinkUnavailable,
        onSelect: () => runFormat(formatWikilink)
      },
      {
        id: 'external-link',
        label: t.notes.externalLinkLabel,
        disabled: busy || !canExternalLink,
        description: canExternalLink ? undefined : t.notes.externalLinkUnavailable,
        onSelect: () => runFormat(formatExternalLink)
      },
      {
        id: 'tag',
        label: t.notes.tagLabel,
        disabled: busy || !canTag,
        description: canTag ? undefined : t.notes.tagUnavailable,
        onSelect: () => runFormat(formatTag)
      },
      {
        id: 'extract',
        label: t.notes.extract,
        separatorBefore: true,
        disabled: busy || !hasText,
        onSelect: () => {
          void performExtract();
        }
      },
      {
        id: 'kanban',
        label: t.notes.sendToKanban,
        disabled: busy || !hasText || !kanban.available,
        description: hasText ? kanbanDescription : t.notes.selectionEmpty,
        onSelect: () => {
          void performKanban();
        }
      }
    ];
  });

  function clearNoticeTimer(): void {
    if (noticeTimer !== null) {
      clearTimeout(noticeTimer);
      noticeTimer = null;
    }
  }

  function showNotice(next: EditorNotice | null): void {
    clearNoticeTimer();
    notice = next;
    if (next !== null && next.tone === 'info') {
      noticeTimer = setTimeout(() => {
        notice = null;
        noticeTimer = null;
      }, 6500);
    }
  }

  function focusedSelection(): SelectionRange | null {
    if (view === null) {
      return null;
    }
    const selection = view.state.selection.main;
    return selection.empty ? null : { from: selection.from, to: selection.to };
  }

  function closeMenu(): void {
    menu = null;
    view?.focus();
  }

  function runFormat(command: (target: EditorView) => boolean): void {
    if (view === null) {
      return;
    }
    const current = view;
    menu = null;
    current.focus();
    command(current);
  }

  async function handleOpenWikilink(target: string): Promise<void> {
    const current = view;
    if (current === null) {
      return;
    }

    menu = null;
    setEditorEditable(current, false);
    const result = await openWikilinkAction(session, target);
    if (!alive) {
      return;
    }
    setEditorEditable(current, true);
    if (result !== null) {
      showNotice(result);
    }
  }

  async function handleOpenExternal(url: string): Promise<void> {
    const opened = await openExternalUrl(url);
    if (!alive) {
      return;
    }
    if (!opened) {
      showNotice({ tone: 'error', text: t.notes.openExternalFailed });
    }
  }

  async function performExtract(): Promise<void> {
    const current = view;
    const range = focusedSelection();
    if (current === null || range === null) {
      return;
    }

    menu = null;
    showNotice(null);
    setEditorEditable(current, false);
    const result = await extractSelectionAction(session, range);
    if (!alive) {
      return;
    }
    if (result !== null) {
      setEditorEditable(current, true);
      current.focus();
      showNotice(result);
    }
  }

  async function performKanban(): Promise<void> {
    const current = view;
    const range = focusedSelection();
    if (current === null || range === null) {
      return;
    }

    menu = null;
    showNotice(null);
    setEditorEditable(current, false);
    const result = await sendToKanbanAction(session, range);
    if (!alive) {
      return;
    }
    setEditorEditable(current, true);
    current.focus();
    showNotice(result);
  }

  function handleContextMenu(event: MouseEvent): void {
    if (view === null) {
      return;
    }
    const selection = view.state.selection.main;
    if (selection.empty) {
      return;
    }
    event.preventDefault();
    menu = {
      x: event.clientX,
      y: event.clientY,
      selectionText: view.state.sliceDoc(selection.from, selection.to)
    };
  }

  onMount(() => {
    if (host === null || notePath === null) {
      return;
    }

    const mountedPath = notePath;
    view = createNoteEditor(host, {
      doc: session.draftContent,
      ariaLabel: i18n.catalog.notes.contentAria(file?.title ?? ''),
      getFiles: () => session.snapshot.files,
      getCurrentPath: () => session.selectedPath,
      getTags: () => session.snapshot.tags.map((entry) => entry.tag),
      onOpenWikilink: (target) => {
        void handleOpenWikilink(target);
      },
      onOpenExternal: (url) => {
        void handleOpenExternal(url);
      },
      onChange: (content) => {
        if (session.selectedPath === mountedPath) {
          session.editNote(content);
        }
      }
    });

    return () => {
      alive = false;
      clearNoticeTimer();
      view?.destroy();
      view = null;
      void session.flushPendingSave();
    };
  });
</script>

{#if file && file.kind === 'note'}
  <div class="note-editor">
    <header class="note-editor__header">
      {@render headerAction?.()}
      <span class="note-editor__icon" aria-hidden="true"><Icon name="note" size={17} /></span>
      <div class="note-editor__meta">
        <span class="note-editor__path">{file.path}</span>
        <span class="note-editor__hint">{t.notes.livePreviewHint}</span>
      </div>
      <span class="save-state save-state--{session.saveStatus}" role="status" aria-live="polite">
        <span class="save-state__dot" aria-hidden="true"></span>
        {saveLabel}
      </span>
    </header>

    {#if session.saveError}
      <div class="note-editor__error" role="alert">
        <span>{session.saveError}</span>
        <button type="button" onclick={() => void session.flushPendingSave()}>
          {t.common.tryAgain}
        </button>
      </div>
    {/if}

    {#if notice}
      <div
        class="note-editor__notice note-editor__notice--{notice.tone}"
        role={notice.tone === 'error' ? 'alert' : 'status'}
      >
        <span>{notice.text}</span>
        <button type="button" aria-label={t.common.closeNotice} title={t.common.closeNotice} onclick={() => showNotice(null)}>
          <Icon name="x" size={13} />
        </button>
      </div>
    {/if}

    <div class="note-editor__body">
      <div
        class="note-editor__host"
        role="group"
        aria-label={t.notes.editorAreaAria}
        bind:this={host}
        oncontextmenu={handleContextMenu}
      ></div>
    </div>

    <footer class="note-editor__footer">
      <span>{t.notes.autoSaveHint}</span>
      <span class="note-editor__footer-hint">
        {t.notes.wikilinkHint}
      </span>
    </footer>

    {#if menu}
      <NoteContextMenu x={menu.x} y={menu.y} items={menuItems} onClose={closeMenu} />
    {/if}
  </div>
{/if}

<style>
  .note-editor {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--bg-app);
  }

  .note-editor__header {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px clamp(16px, 3vw, 28px);
    border-bottom: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
  }

  .note-editor__icon {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  .note-editor__meta {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .note-editor__path {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-secondary);
    font-family: var(--font-mono);
    font-size: 0.72rem;
  }

  .note-editor__hint {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-muted);
    font-size: 0.7rem;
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

  .note-editor__error,
  .note-editor__notice {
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

  .note-editor__error {
    border-color: var(--danger);
    background: color-mix(in srgb, var(--danger) 10%, var(--bg-app));
    color: var(--danger);
  }

  .note-editor__notice--info {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--text-secondary);
  }

  .note-editor__notice--error {
    border-color: var(--warning);
    background: color-mix(in srgb, var(--warning) 9%, var(--bg-app));
    color: var(--warning);
  }

  .note-editor__error button,
  .note-editor__notice button {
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

  .note-editor__body {
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;
  }

  .note-editor__host {
    height: 100%;
    min-height: 0;
  }

  .note-editor__footer {
    flex: 0 0 auto;
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 8px clamp(16px, 3vw, 28px);
    border-top: 1px solid var(--border-subtle);
    color: var(--text-muted);
    font-size: 0.68rem;
  }

  .note-editor__footer-hint {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (max-width: 720px) {
    .note-editor__hint,
    .note-editor__footer-hint {
      display: none;
    }
  }
</style>
