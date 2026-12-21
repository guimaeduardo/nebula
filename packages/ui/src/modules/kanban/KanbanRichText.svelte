<script lang="ts">
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import {
    parseKanbanBlocks,
    parseKanbanInline,
    type KanbanInlineToken
  } from './kanbanMarkdown.ts';

  interface Props {
    text: string;
    variant?: 'title' | 'body';
    onOpenWikilink: (target: string) => void;
  }

  let { text, variant = 'body', onOpenWikilink }: Props = $props();
  const t = $derived(i18n.catalog);

  const blocks = $derived(
    variant === 'title'
      ? [
          {
            type: 'paragraph' as const,
            tokens: parseKanbanInline(text.replace(/\r?\n/g, ' '))
          }
        ]
      : parseKanbanBlocks(text)
  );

  function openWikilink(event: MouseEvent, target: string): void {
    event.stopPropagation();
    onOpenWikilink(target);
  }
</script>

{#snippet inlineTokens(tokens: KanbanInlineToken[])}
  {#each tokens as token, index (index)}{#if token.type === 'text'}{token.text}{:else if token.type === 'wikilink'}<button type="button" class="rt__wikilink" title={t.notes.openWikilinkTitle(token.target)} onclick={(event) => openWikilink(event, token.target)}>{token.label}</button>{:else if token.type === 'tag'}<span class="rt__tag" title={`#${token.tag}`}>{token.raw}</span>{:else if token.type === 'code'}<code class="rt__code">{token.text}</code>{:else if token.type === 'strong'}<strong class="rt__strong">{token.text}</strong>{:else if token.type === 'em'}<em>{token.text}</em>{:else}<s>{token.text}</s>{/if}{/each}
{/snippet}

<div class="rt" class:rt--title={variant === 'title'}>
  {#if blocks.length === 0}
    <p class="rt__empty">{t.kanban.richText.empty}</p>
  {:else}
    {#each blocks as block, index (index)}
      {#if block.type === 'heading'}
        <p class="rt__heading rt__heading--{block.level}">{@render inlineTokens(block.tokens)}</p>
      {:else if block.type === 'list'}
        <p class="rt__list-item" class:rt__list-item--ordered={block.ordered}>
          <span class="rt__marker">{block.marker}</span>
          <span class="rt__list-text">{@render inlineTokens(block.tokens)}</span>
        </p>
      {:else}
        <p class="rt__paragraph">{@render inlineTokens(block.tokens)}</p>
      {/if}
    {/each}
  {/if}
</div>

<style>
  .rt {
    min-width: 0;
    color: inherit;
    font-size: 0.78rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .rt--title {
    font-size: inherit;
    line-height: 1.4;
    font-weight: inherit;
  }

  .rt__paragraph,
  .rt__heading,
  .rt__list-item {
    margin: 0;
    white-space: pre-wrap;
  }

  .rt__paragraph + .rt__paragraph,
  .rt__paragraph + .rt__heading,
  .rt__heading + .rt__paragraph,
  .rt__list-item + .rt__paragraph,
  .rt__paragraph + .rt__list-item,
  .rt__list-item + .rt__list-item {
    margin-top: 5px;
  }

  .rt__heading {
    font-weight: 660;
  }

  .rt__heading--1 {
    font-size: 1.02em;
  }

  .rt__heading--2 {
    font-size: 0.96em;
  }

  .rt__heading--3 {
    font-size: 0.9em;
  }

  .rt__list-item {
    display: flex;
    align-items: flex-start;
    gap: 6px;
  }

  .rt__marker {
    flex: 0 0 auto;
    min-width: 14px;
    color: var(--card-counter-text, var(--text-muted));
    font-variant-numeric: tabular-nums;
  }

  .rt__list-text {
    min-width: 0;
  }

  .rt__wikilink {
    display: inline;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--card-link, var(--accent));
    font: inherit;
    text-align: left;
    text-decoration: underline;
    text-decoration-style: dotted;
    text-underline-offset: 2px;
    cursor: pointer;
  }

  .rt__wikilink:hover {
    color: var(--card-link, var(--accent-hover));
    text-decoration-style: solid;
  }

  .rt__tag {
    display: inline;
    padding: 1px 4px;
    border-radius: var(--radius-xs);
    background: var(--card-chip-bg, var(--bg-accent-soft));
    color: var(--card-chip-text, var(--accent));
    font-size: 0.92em;
    font-weight: 560;
  }

  .rt__code {
    padding: 1px 4px;
    border-radius: 4px;
    background: var(--card-counter-bg, var(--bg-input));
    color: var(--card-counter-text, inherit);
    font-family: var(--font-mono);
    font-size: 0.9em;
  }

  .rt__strong {
    font-weight: 660;
  }

  .rt__empty {
    margin: 0;
    color: var(--card-counter-text, var(--text-muted));
    font-style: italic;
  }
</style>
