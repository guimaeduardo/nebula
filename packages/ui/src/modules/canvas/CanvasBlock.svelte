<script lang="ts">
  import type { IndexedFile } from '@nebula/core-indexer';
  import {
    parseBlockMarkdown,
    type BoardBlock,
    type MarkdownInlineToken
  } from '@nebula/shared';
  import Icon from '#lib/components/Icon.svelte';
  import { markdownAutocomplete } from '#lib/editor/autocomplete/markdownAutocomplete.svelte.ts';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import CanvasImage from './CanvasImage.svelte';
  import type { CanvasRect } from './canvasGeometry';
  import type { CanvasWikilinkResolution } from './canvasWikilinks';

  interface Props {
    block: BoardBlock;
    rect: CanvasRect;
    selected: boolean;
    editing: boolean;
    draft: string;
    noteTitle: string | null;
    completionFiles: readonly IndexedFile[];
    completionTags: readonly string[];
    completionCurrentPath: string | null;
    autocompleteScale: number;
    readAttachment: (path: string) => Promise<Blob>;
    onPointerDown: (event: PointerEvent, block: BoardBlock) => void;
    onDraftInput: (value: string) => void;
    onCommitEdit: () => void;
    onCancelEdit: () => void;
    onResizePointerDown: (event: PointerEvent, block: BoardBlock) => void;
    onConnectPointerDown: (event: PointerEvent, block: BoardBlock) => void;
    onOpenNote: (path: string) => void;
    resolveWikilink: (target: string) => CanvasWikilinkResolution;
    onOpenWikilink: (target: string) => void;
  }

  let {
    block,
    rect,
    selected,
    editing,
    draft,
    noteTitle,
    completionFiles,
    completionTags,
    completionCurrentPath,
    autocompleteScale,
    readAttachment,
    onPointerDown,
    onDraftInput,
    onCommitEdit,
    onCancelEdit,
    onResizePointerDown,
    onConnectPointerDown,
    onOpenNote,
    resolveWikilink,
    onOpenWikilink
  }: Props = $props();
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);

  const typeLabel = $derived(
    block.type === 'text'
      ? t.canvas.block.typeText
      : block.type === 'note-ref'
        ? t.canvas.block.typeNote
        : t.canvas.block.typeImage
  );

  const markdownBlocks = $derived(
    block.type === 'text' ? parseBlockMarkdown(block.content ?? '') : []
  );

  function focusEditor(node: HTMLTextAreaElement): { destroy: () => void } {
    const frame = requestAnimationFrame(() => {
      node.focus();
      node.setSelectionRange(node.value.length, node.value.length);
    });
    return { destroy: () => cancelAnimationFrame(frame) };
  }

  function handleEditorKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancelEdit();
      return;
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.stopPropagation();
      onCommitEdit();
    }
  }
</script>

{#snippet inlineTokens(tokens: MarkdownInlineToken[])}
  {#each tokens as token, index (index)}{@const resolution = token.type === 'wikilink' ? resolveWikilink(token.target) : null}{#if token.type === 'text'}{token.text}{:else if token.type === 'code'}<code class="canvas-md__code">{token.text}</code>{:else if token.type === 'strong'}<strong class="canvas-md__strong">{token.text}</strong>{:else if token.type === 'em'}<em class="canvas-md__em">{token.text}</em>{:else if token.type === 'tag'}<span class="canvas-md__tag" title={`#${token.tag}`}>{token.raw}</span>{:else if token.type === 'wikilink' && resolution !== null}<button type="button" class="canvas-md__wikilink" class:canvas-md__wikilink--missing={resolution.status !== 'resolved'} title={resolution.status === 'resolved' ? t.canvas.block.openWikilinkTitle(resolution.path) : resolution.status === 'ambiguous' ? t.canvas.block.ambiguousWikilinkTitle(token.target) : t.canvas.block.missingWikilinkTitle(token.target)} onpointerdown={(event) => event.stopPropagation()} onclick={(event) => { event.stopPropagation(); onOpenWikilink(token.target); }}>{token.label}</button>{/if}{/each}
{/snippet}

<div
  class="canvas-block canvas-block--{block.type}"
  class:canvas-block--selected={selected}
  class:canvas-block--editing={editing}
  style:width={`${rect.w}px`}
  style:height={`${rect.h}px`}
  style:transform={`translate3d(${rect.x}px, ${rect.y}px, 0)`}
  data-canvas-block
  data-block-id={block.id}
  role="group"
  aria-label={`${typeLabel}: ${block.type === 'text' ? (block.content ?? t.canvas.block.emptyContent) : (block.ref ?? t.canvas.block.noReference)}`}
  onpointerdown={(event) => onPointerDown(event, block)}
>
  {#if block.type === 'note-ref' || block.tags.length > 0}
    <div class="canvas-block__header">
      {#if block.type === 'note-ref'}
        <span class="canvas-block__type" title={t.canvas.block.linkedNote}>
          <Icon name="note" size={12} />
        </span>
      {/if}
      {#if block.tags.length > 0}
        <span class="canvas-block__tags">
          {#each block.tags.slice(0, 3) as tag (tag)}
            <span class="canvas-block__tag">#{tag}</span>
          {/each}
          {#if block.tags.length > 3}
            <span class="canvas-block__tag">+{formatNumber(block.tags.length - 3, locale)}</span>
          {/if}
        </span>
      {/if}
    </div>
  {/if}

  <div class="canvas-block__body">
    {#if block.type === 'text'}
      {#if editing}
        <textarea
          class="canvas-block__editor"
          value={draft}
          aria-label={t.canvas.block.editorAria}
          use:focusEditor
          oninput={(event) => onDraftInput(event.currentTarget.value)}
          use:markdownAutocomplete={{
            files: completionFiles,
            tags: completionTags,
            currentPath: completionCurrentPath,
            scale: autocompleteScale,
            onApply: onDraftInput
          }}
          onblur={onCommitEdit}
          onkeydown={handleEditorKeydown}
          onpointerdown={(event) => event.stopPropagation()}
        ></textarea>
      {:else if markdownBlocks.length > 0}
        <div class="canvas-md">
          {#each markdownBlocks as mdBlock, index (index)}
            {#if mdBlock.type === 'heading'}
              <p class="canvas-md__heading canvas-md__heading--{mdBlock.level}">{@render inlineTokens(mdBlock.tokens)}</p>
            {:else if mdBlock.type === 'list'}
              <div class="canvas-md__list-item">
                <span class="canvas-md__marker">{mdBlock.marker}</span>
                <span class="canvas-md__list-text">{@render inlineTokens(mdBlock.tokens)}</span>
              </div>
            {:else}
              <p class="canvas-md__paragraph">{@render inlineTokens(mdBlock.tokens)}</p>
            {/if}
          {/each}
        </div>
      {:else}
        <p class="canvas-block__empty">{t.canvas.block.doubleClickEdit}</p>
      {/if}
    {:else if block.type === 'note-ref'}
      {#if block.ref && noteTitle !== null}
        <div class="canvas-block__note">
          <span class="canvas-block__note-title">{noteTitle}</span>
          <code class="canvas-block__note-path">{block.ref}</code>
          <button
            type="button"
            class="canvas-block__action"
            onpointerdown={(event) => event.stopPropagation()}
            onclick={() => onOpenNote(block.ref ?? '')}
          >
            {t.canvas.block.openNote}
          </button>
        </div>
      {:else}
        <div class="canvas-block__note canvas-block__note--missing">
          <span class="canvas-block__note-title">
            <Icon name="warning" size={13} /> {t.canvas.block.noteNotFound}
          </span>
          <code class="canvas-block__note-path">{block.ref ?? t.canvas.block.noReference}</code>
        </div>
      {/if}
    {:else}
      <CanvasImage path={block.ref} {readAttachment} />
    {/if}
  </div>

  {#if selected && !editing}
    <button
      type="button"
      class="canvas-block__port"
      title={t.canvas.block.connectTitle}
      aria-label={t.canvas.block.connectAria}
      onpointerdown={(event) => onConnectPointerDown(event, block)}
    ></button>
    <button
      type="button"
      class="canvas-block__resize"
      title={t.canvas.block.resizeTitle}
      aria-label={t.canvas.block.resizeAria}
      onpointerdown={(event) => onResizePointerDown(event, block)}
    ></button>
  {/if}
</div>

<style>
  .canvas-block {
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    flex-direction: column;
    min-width: 0;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
    color: var(--text-primary);
    box-shadow: var(--shadow-sm);
    overflow: visible;
    user-select: none;
    touch-action: none;
    cursor: grab;
    will-change: transform;
    transition:
      border-color var(--transition-fast),
      box-shadow var(--transition-fast);
  }

  .canvas-block:hover {
    border-color: var(--border-accent);
  }

  .canvas-block--selected {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px var(--focus-ring), var(--shadow-md);
    z-index: 2;
  }

  .canvas-block--editing {
    cursor: default;
    z-index: 3;
  }

  .canvas-block--note-ref {
    background: color-mix(in srgb, var(--bg-elevated) 86%, var(--accent) 14%);
  }

  .canvas-block--image {
    background: var(--bg-input);
  }

  .canvas-block__header {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
    padding: 7px 10px 0;
    pointer-events: none;
  }

  .canvas-block__type {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--text-muted);
    font-size: 0.61rem;
    font-weight: 650;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    white-space: nowrap;
  }

  .canvas-block__tags {
    display: flex;
    gap: 4px;
    min-width: 0;
    overflow: hidden;
  }

  .canvas-block__tag {
    flex: 0 0 auto;
    padding: 1px 6px;
    border-radius: var(--radius-pill);
    background: var(--bg-accent-soft);
    color: var(--accent);
    font-size: 0.6rem;
    font-weight: 600;
    white-space: nowrap;
  }

  .canvas-block__body {
    flex: 1 1 auto;
    min-height: 0;
    padding: 6px 10px 9px;
    overflow: hidden;
  }

  .canvas-md {
    min-width: 0;
    color: var(--text-primary);
    font-size: 0.78rem;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }

  .canvas-md__paragraph,
  .canvas-md__heading,
  .canvas-md__list-item {
    margin: 0;
    white-space: pre-wrap;
  }

  .canvas-md__paragraph + .canvas-md__paragraph,
  .canvas-md__paragraph + .canvas-md__heading,
  .canvas-md__heading + .canvas-md__paragraph,
  .canvas-md__list-item + .canvas-md__paragraph,
  .canvas-md__paragraph + .canvas-md__list-item,
  .canvas-md__list-item + .canvas-md__list-item {
    margin-top: 5px;
  }

  .canvas-md__heading {
    font-weight: 660;
  }

  .canvas-md__heading--1 {
    font-size: 1.02em;
  }

  .canvas-md__heading--2 {
    font-size: 0.96em;
  }

  .canvas-md__heading--3 {
    font-size: 0.9em;
  }

  .canvas-md__list-item {
    display: flex;
    align-items: flex-start;
    gap: 6px;
  }

  .canvas-md__marker {
    flex: 0 0 auto;
    min-width: 10px;
    color: var(--text-muted);
  }

  .canvas-md__list-text {
    min-width: 0;
  }

  .canvas-md__wikilink {
    display: inline;
    padding: 0 1px;
    border: 0;
    border-radius: 3px;
    background: transparent;
    color: var(--accent);
    font: inherit;
    text-align: left;
    text-decoration: underline dotted;
    text-underline-offset: 2px;
    cursor: pointer;
  }

  .canvas-md__wikilink:hover {
    color: var(--accent-hover);
    text-decoration-style: solid;
  }

  .canvas-md__wikilink--missing {
    color: var(--warning);
    text-decoration-style: dashed;
  }

  .canvas-md__wikilink--missing:hover {
    color: var(--warning);
    background: color-mix(in srgb, var(--warning) 12%, transparent);
  }

  .canvas-md__tag {
    display: inline;
    padding: 1px 4px;
    border-radius: var(--radius-xs);
    background: var(--bg-accent-soft);
    color: var(--accent);
    font-size: 0.92em;
    font-weight: 560;
  }

  .canvas-md__code {
    padding: 1px 4px;
    border-radius: 4px;
    background: var(--bg-input);
    color: var(--text-primary);
    font-family: var(--font-mono);
    font-size: 0.9em;
  }

  .canvas-md__strong {
    font-weight: 660;
  }

  .canvas-md__em {
    font-style: italic;
  }

  .canvas-block__empty {
    color: var(--text-muted);
    font-size: 0.74rem;
    font-style: italic;
  }

  .canvas-block__editor {
    display: block;
    width: 100%;
    height: 100%;
    padding: 6px 7px;
    border: 1px solid var(--border-accent);
    border-radius: var(--radius-xs);
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 0.78rem;
    line-height: 1.45;
    resize: none;
    outline: none;
    user-select: text;
    cursor: text;
  }

  .canvas-block__note {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    min-width: 0;
  }

  .canvas-block__note-title {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-primary);
    font-size: 0.78rem;
    font-weight: 620;
  }

  .canvas-block__note-path {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.62rem;
  }

  .canvas-block__note--missing .canvas-block__note-title {
    color: var(--warning);
  }

  .canvas-block__action {
    margin-top: 2px;
    padding: 3px 8px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
    font-size: 0.67rem;
    font-weight: 600;
  }

  .canvas-block__action:hover {
    background: var(--bg-hover);
  }

  .canvas-block__port,
  .canvas-block__resize {
    position: absolute;
    z-index: 4;
    padding: 0;
    border: 1.5px solid var(--accent);
    background: var(--bg-elevated);
    box-shadow: var(--shadow-sm);
    touch-action: none;
  }

  .canvas-block__port {
    top: 50%;
    right: -8px;
    width: 14px;
    height: 14px;
    margin-top: -7px;
    border-radius: 50%;
    cursor: crosshair;
  }

  .canvas-block__port:hover {
    background: var(--accent);
  }

  .canvas-block__resize {
    right: -3px;
    bottom: -3px;
    width: 16px;
    height: 16px;
    border-radius: 4px 0 var(--radius-md) 0;
    cursor: nwse-resize;
  }

  .canvas-block__resize:hover {
    background: var(--accent);
  }
</style>
