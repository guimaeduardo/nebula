<script lang="ts">
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import type { MentionMenuController } from './markdownAutocomplete.svelte.ts';
  import type { MentionCandidate } from './mentions';

  interface Props {
    controller: MentionMenuController;
    onChoose: (candidate: MentionCandidate) => void;
  }

  let { controller, onChoose }: Props = $props();
  const t = $derived(i18n.catalog);

  function detailFor(candidate: MentionCandidate): string {
    return candidate.kind === 'tag'
      ? t.notes.autocompleteTag
      : t.notes.kinds[candidate.kind];
  }

  function keepFocus(event: PointerEvent): void {
    event.preventDefault();
    event.stopPropagation();
  }

  function chooseFromPointer(event: PointerEvent, candidate: MentionCandidate): void {
    event.preventDefault();
    event.stopPropagation();
    onChoose(candidate);
  }
</script>

<div
  id={controller.id}
  class="mention-autocomplete"
  class:mention-autocomplete--above={controller.placement === 'above'}
  style:left={`${controller.left}px`}
  style:top={`${controller.top}px`}
  style:visibility={controller.positioned ? 'visible' : 'hidden'}
  role="listbox"
  tabindex="-1"
  aria-label={t.notes.autocompleteAria}
  hidden={!controller.open}
  onpointerdown={keepFocus}
>
  {#if controller.open}
    {#each controller.items as candidate, index (candidate.id)}
      <button
        id={`${controller.id}-option-${index}`}
        type="button"
        tabindex="-1"
        class="mention-autocomplete__item"
        class:mention-autocomplete__item--active={index === controller.activeIndex}
        role="option"
        aria-selected={index === controller.activeIndex}
        title={candidate.description}
        onpointermove={() => controller.setActive(index)}
        onpointerdown={(event) => chooseFromPointer(event, candidate)}
        onclick={() => onChoose(candidate)}
      >
        <span class="mention-autocomplete__label">{candidate.label}</span>
        <span class="mention-autocomplete__detail">{detailFor(candidate)}</span>
      </button>
    {/each}
  {/if}
</div>

<style>
  .mention-autocomplete {
    position: fixed;
    z-index: 1200;
    width: max-content;
    min-width: 220px;
    max-width: min(320px, calc(100vw - 16px));
    max-height: 248px;
    overflow-y: auto;
    padding: 4px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-md);
    background: var(--bg-elevated);
    color: var(--text-primary);
    box-shadow: var(--shadow-md);
    font-family: var(--font-sans);
  }

  .mention-autocomplete[hidden] {
    display: none;
  }

  .mention-autocomplete__item {
    width: 100%;
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 6px 8px;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--text-primary);
    font: inherit;
    font-size: 0.79rem;
    text-align: left;
    cursor: pointer;
  }

  .mention-autocomplete__item--active {
    background: var(--bg-accent-soft);
  }

  .mention-autocomplete__label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }

  .mention-autocomplete__detail {
    flex: 0 0 auto;
    margin-left: auto;
    color: var(--text-muted);
    font-size: 0.7rem;
  }
</style>
