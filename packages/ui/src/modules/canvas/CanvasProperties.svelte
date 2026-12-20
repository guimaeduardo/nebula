<script lang="ts">
  import { untrack } from 'svelte';
  import type { BoardBlock, BoardBlockPatch, BoardEdge } from '@nebula/shared';
  import Icon from '#lib/components/Icon.svelte';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';

  interface NoteOption {
    path: string;
    title: string;
  }

  interface Props {
    block: BoardBlock | null;
    edge: BoardEdge | null;
    notes: NoteOption[];
    onUpdateBlock: (patch: BoardBlockPatch) => void;
    onUpdateEdge: (label: string) => void;
    onDelete: () => void;
    onEditText: () => void;
    onOpenNote: (path: string) => void;
  }

  let { block, edge, notes, onUpdateBlock, onUpdateEdge, onDelete, onEditText, onOpenNote }: Props =
    $props();

  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);

  let tagDraft = $state('');
  let labelDraft = $state(untrack(() => edge?.label ?? ''));

  const typeLabel = $derived(
    block === null
      ? ''
      : block.type === 'text'
        ? t.canvas.properties.typeText
        : block.type === 'note-ref'
          ? t.canvas.properties.typeNote
          : t.canvas.properties.typeImage
  );

  const selectedNoteExists = $derived(
    block?.type === 'note-ref' && block.ref !== undefined
      ? notes.some((note) => note.path === block.ref)
      : false
  );

  function addTag(): void {
    if (block === null) {
      return;
    }
    const value = tagDraft.trim();
    if (value.length === 0) {
      return;
    }
    onUpdateBlock({ tags: [...block.tags, value] });
    tagDraft = '';
  }

  function removeTag(tag: string): void {
    if (block === null) {
      return;
    }
    onUpdateBlock({ tags: block.tags.filter((entry) => entry !== tag) });
  }

  function handleTagKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      addTag();
    }
  }

  function commitEdgeLabel(): void {
    if (edge !== null && labelDraft.trim() !== edge.label) {
      onUpdateEdge(labelDraft);
    }
  }
</script>

<aside class="canvas-properties" aria-label={t.canvas.properties.panelAria}>
  {#if block !== null}
    <header class="canvas-properties__header">
      <span class="canvas-properties__eyebrow">{typeLabel}</span>
      <code class="canvas-properties__id">{block.id}</code>
    </header>

    <section class="canvas-properties__section">
      {#if block.type === 'text'}
        <p class="canvas-properties__hint">{t.canvas.properties.textHint}</p>
        <button
          type="button"
          class="canvas-properties__button"
          onclick={() => onEditText()}
        >
          {t.canvas.properties.editText}
        </button>
      {:else if block.type === 'note-ref'}
        <label class="canvas-properties__label" for="canvas-note-ref">{t.canvas.properties.linkedNote}</label>
        <select
          id="canvas-note-ref"
          class="canvas-properties__control"
          value={block.ref ?? ''}
          onchange={(event) => onUpdateBlock({ ref: event.currentTarget.value })}
        >
          {#if !selectedNoteExists}
            <option value={block.ref ?? ''}>
              {block.ref ? t.canvas.properties.missingRef(block.ref) : t.canvas.properties.selectNote}
            </option>
          {/if}
          {#each notes as note (note.path)}
            <option value={note.path}>{note.title}</option>
          {/each}
        </select>
        {#if selectedNoteExists && block.ref}
          <button
            type="button"
            class="canvas-properties__button"
            onclick={() => onOpenNote(block.ref ?? '')}
          >
            {t.canvas.properties.openNote}
          </button>
        {/if}
      {:else}
        <p class="canvas-properties__hint">
          {t.canvas.properties.imageHintBefore} <code>anexos/</code> {t.canvas.properties.imageHintAfter}
        </p>
        <code class="canvas-properties__ref">{block.ref ?? t.canvas.block.noReference}</code>
      {/if}
    </section>

    <section class="canvas-properties__section">
      <span class="canvas-properties__label">{t.canvas.properties.tagsLabel}</span>
      {#if block.tags.length > 0}
        <div class="canvas-properties__tags">
          {#each block.tags as tag (tag)}
            <span class="canvas-properties__tag">
              #{tag}
              <button
                type="button"
                aria-label={t.canvas.properties.removeTagAria(tag)}
                title={t.canvas.properties.removeTagTitle(tag)}
                onclick={() => removeTag(tag)}
              >
                <Icon name="x" size={10} />
              </button>
            </span>
          {/each}
        </div>
      {/if}
      <input
        class="canvas-properties__control"
        type="text"
        placeholder={t.canvas.properties.addTagPlaceholder}
        aria-label={t.canvas.properties.addTagAria}
        bind:value={tagDraft}
        onkeydown={handleTagKeydown}
      />
    </section>

    <section class="canvas-properties__section canvas-properties__section--meta">
      <span>x {formatNumber(block.x, locale)} · y {formatNumber(block.y, locale)}</span>
      <span>{formatNumber(block.w, locale)} × {formatNumber(block.h, locale)}</span>
    </section>

    <button type="button" class="canvas-properties__delete" onclick={() => onDelete()}>
      <Icon name="trash" size={14} />
      {t.canvas.properties.deleteBlock}
    </button>
  {:else if edge !== null}
    <header class="canvas-properties__header">
      <span class="canvas-properties__eyebrow">{t.canvas.properties.edge}</span>
      <code class="canvas-properties__id">{edge.id}</code>
    </header>

    <section class="canvas-properties__section">
      <label class="canvas-properties__label" for="canvas-edge-label">{t.canvas.properties.label}</label>
      <input
        id="canvas-edge-label"
        class="canvas-properties__control"
        type="text"
        placeholder={t.canvas.properties.labelPlaceholder}
        bind:value={labelDraft}
        onblur={commitEdgeLabel}
        onkeydown={(event) => {
          if (event.key === 'Enter') {
            event.currentTarget.blur();
          }
        }}
      />
      <p class="canvas-properties__hint">
        {edge.from} → {edge.to}
      </p>
    </section>

    <button type="button" class="canvas-properties__delete" onclick={() => onDelete()}>
      <Icon name="trash" size={14} />
      {t.canvas.properties.deleteEdge}
    </button>
  {:else}
    <div class="canvas-properties__empty">
      <span class="canvas-properties__empty-icon"><Icon name="board" size={20} /></span>
      <strong>{t.canvas.properties.emptyTitle}</strong>
      <p>{t.canvas.properties.emptyHint}</p>
    </div>
  {/if}
</aside>

<style>
  .canvas-properties {
    flex: 0 0 auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: 248px;
    padding: 14px 14px 16px;
    border-left: 1px solid var(--border-subtle);
    background: var(--bg-sidebar);
    overflow-y: auto;
  }

  .canvas-properties__header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .canvas-properties__eyebrow {
    color: var(--text-primary);
    font-size: 0.76rem;
    font-weight: 650;
  }

  .canvas-properties__id {
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.62rem;
  }

  .canvas-properties__section {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .canvas-properties__section--meta {
    flex-direction: row;
    justify-content: space-between;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--border-subtle);
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.64rem;
    font-variant-numeric: tabular-nums;
  }

  .canvas-properties__label {
    color: var(--text-secondary);
    font-size: 0.7rem;
    font-weight: 620;
  }

  .canvas-properties__hint {
    color: var(--text-muted);
    font-size: 0.7rem;
    line-height: 1.5;
  }

  .canvas-properties__hint code,
  .canvas-properties__ref {
    color: var(--text-secondary);
    font-family: var(--font-mono);
    font-size: 0.64rem;
    overflow-wrap: anywhere;
  }

  .canvas-properties__control {
    width: 100%;
    min-height: 32px;
    padding: 6px 8px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 0.75rem;
  }

  .canvas-properties__control:focus {
    outline: none;
    border-color: var(--border-accent);
    box-shadow: 0 0 0 2px var(--focus-ring);
  }

  .canvas-properties__button,
  .canvas-properties__delete {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    align-self: flex-start;
    min-height: 30px;
    padding: 0 10px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
    color: var(--text-secondary);
    font-size: 0.72rem;
    font-weight: 600;
  }

  .canvas-properties__button:hover {
    border-color: var(--border-accent);
    color: var(--text-primary);
  }

  .canvas-properties__delete {
    margin-top: auto;
    border-color: color-mix(in srgb, var(--danger) 45%, var(--border-strong));
    color: var(--danger);
  }

  .canvas-properties__delete:hover {
    background: color-mix(in srgb, var(--danger) 12%, transparent);
  }

  .canvas-properties__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .canvas-properties__tag {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px 4px 2px 7px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 0.67rem;
  }

  .canvas-properties__tag button {
    display: inline-grid;
    place-items: center;
    width: 17px;
    height: 17px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--text-muted);
  }

  .canvas-properties__tag button:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .canvas-properties__empty {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 7px;
    color: var(--text-muted);
    font-size: 0.72rem;
    line-height: 1.5;
  }

  .canvas-properties__empty strong {
    color: var(--text-secondary);
    font-size: 0.76rem;
  }

  .canvas-properties__empty-icon {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    color: var(--success);
  }

  @media (max-width: 860px) {
    .canvas-properties {
      width: 210px;
    }
  }

  @media (max-width: 640px) {
    .canvas-properties {
      display: none;
    }
  }
</style>
