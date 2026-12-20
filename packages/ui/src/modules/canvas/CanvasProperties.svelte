<script lang="ts">
  import { untrack } from 'svelte';
  import type { BoardBlock, BoardBlockPatch, BoardEdge } from '@nebula/shared';
  import Icon from '#lib/components/Icon.svelte';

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

  let tagDraft = $state('');
  let labelDraft = $state(untrack(() => edge?.label ?? ''));

  const typeLabel = $derived(
    block === null
      ? ''
      : block.type === 'text'
        ? 'Bloco de texto'
        : block.type === 'note-ref'
          ? 'Nota vinculada'
          : 'Bloco de imagem'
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

<aside class="canvas-properties" aria-label="Propriedades do canvas">
  {#if block !== null}
    <header class="canvas-properties__header">
      <span class="canvas-properties__eyebrow">{typeLabel}</span>
      <code class="canvas-properties__id">{block.id}</code>
    </header>

    <section class="canvas-properties__section">
      {#if block.type === 'text'}
        <p class="canvas-properties__hint">
          Duplo clique no bloco para editar o texto. Aceita [[wikilinks]] e #tags.
        </p>
        <button
          type="button"
          class="canvas-properties__button"
          onclick={() => onEditText()}
        >
          Editar texto
        </button>
      {:else if block.type === 'note-ref'}
        <label class="canvas-properties__label" for="canvas-note-ref">Nota vinculada</label>
        <select
          id="canvas-note-ref"
          class="canvas-properties__control"
          value={block.ref ?? ''}
          onchange={(event) => onUpdateBlock({ ref: event.currentTarget.value })}
        >
          {#if !selectedNoteExists}
            <option value={block.ref ?? ''}>
              {block.ref ? `${block.ref} (ausente)` : 'Selecione uma nota…'}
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
            Abrir nota
          </button>
        {/if}
      {:else}
        <p class="canvas-properties__hint">
          A imagem é carregada de <code>anexos/</code> através do adaptador de armazenamento.
        </p>
        <code class="canvas-properties__ref">{block.ref ?? 'sem referência'}</code>
      {/if}
    </section>

    <section class="canvas-properties__section">
      <span class="canvas-properties__label">Tags do bloco</span>
      {#if block.tags.length > 0}
        <div class="canvas-properties__tags">
          {#each block.tags as tag (tag)}
            <span class="canvas-properties__tag">
              #{tag}
              <button
                type="button"
                aria-label={`Remover tag ${tag}`}
                title={`Remover #${tag}`}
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
        placeholder="Adicionar tag e Enter"
        aria-label="Adicionar tag"
        bind:value={tagDraft}
        onkeydown={handleTagKeydown}
      />
    </section>

    <section class="canvas-properties__section canvas-properties__section--meta">
      <span>x {block.x} · y {block.y}</span>
      <span>{block.w} × {block.h}</span>
    </section>

    <button type="button" class="canvas-properties__delete" onclick={() => onDelete()}>
      <Icon name="trash" size={14} />
      Excluir bloco
    </button>
  {:else if edge !== null}
    <header class="canvas-properties__header">
      <span class="canvas-properties__eyebrow">Ligação</span>
      <code class="canvas-properties__id">{edge.id}</code>
    </header>

    <section class="canvas-properties__section">
      <label class="canvas-properties__label" for="canvas-edge-label">Rótulo</label>
      <input
        id="canvas-edge-label"
        class="canvas-properties__control"
        type="text"
        placeholder="Ex.: detalha"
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
      Excluir ligação
    </button>
  {:else}
    <div class="canvas-properties__empty">
      <span class="canvas-properties__empty-icon"><Icon name="board" size={20} /></span>
      <strong>Nenhum item selecionado</strong>
      <p>
        Clique num bloco ou ligação para ver as propriedades. Arraste do círculo de um bloco
        selecionado para criar uma seta.
      </p>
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
