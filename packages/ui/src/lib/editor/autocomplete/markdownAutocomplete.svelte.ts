import { mount, tick, unmount } from 'svelte';
import type { IndexedFile } from '@nebula/core-indexer';
import MentionAutocompleteMenu from './MentionAutocompleteMenu.svelte';
import {
  applyMentionCompletion,
  buildMentionCandidates,
  clampMenuPosition,
  detectMention,
  moveMentionSelection,
  type MentionCandidate,
  type MentionMatch,
  type MenuPosition
} from './mentions';

let menuSequence = 0;

export class MentionMenuController {
  readonly id = `nb-mention-menu-${++menuSequence}`;
  open = $state(false);
  items = $state<MentionCandidate[]>([]);
  activeIndex = $state(0);
  left = $state(0);
  top = $state(0);
  placement = $state<MenuPosition['placement']>('below');
  positioned = $state(false);

  setItems(items: MentionCandidate[]): void {
    this.items = items;
    this.activeIndex = 0;
    this.open = items.length > 0;
    if (!this.open) {
      this.positioned = false;
    }
  }

  close(): void {
    this.open = false;
    this.items = [];
    this.activeIndex = 0;
    this.positioned = false;
  }

  move(delta: number): void {
    this.activeIndex = moveMentionSelection(this.activeIndex, delta, this.items.length);
  }

  setActive(index: number): void {
    if (index >= 0 && index < this.items.length) {
      this.activeIndex = index;
    }
  }

  setPosition(position: MenuPosition): void {
    this.left = position.left;
    this.top = position.top;
    this.placement = position.placement;
    this.positioned = true;
  }
}

export interface MarkdownAutocompleteParams {
  files: readonly IndexedFile[];
  tags: readonly string[];
  currentPath: string | null;
  scale?: number;
  onApply: (value: string) => void;
}

interface CaretAnchor {
  left: number;
  top: number;
  bottom: number;
  height: number;
}

const MIRRORED_STYLES = [
  'box-sizing',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-transform',
  'text-indent',
  'white-space',
  'overflow-wrap',
  'word-break',
  'tab-size',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width'
] as const;

function measureCaretAnchor(
  textarea: HTMLTextAreaElement,
  caret: number,
  scale: number | undefined
): CaretAnchor {
  const computed = window.getComputedStyle(textarea);
  const mirror = document.createElement('div');
  for (const property of MIRRORED_STYLES) {
    mirror.style.setProperty(property, computed.getPropertyValue(property));
  }
  mirror.style.position = 'fixed';
  mirror.style.top = '0';
  mirror.style.left = '-9999px';
  mirror.style.visibility = 'hidden';
  mirror.style.pointerEvents = 'none';
  mirror.style.boxSizing = 'border-box';
  mirror.style.borderStyle = 'solid';
  mirror.style.width = `${textarea.offsetWidth}px`;
  mirror.style.height = 'auto';
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.textContent = textarea.value.slice(0, caret);

  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  mirror.appendChild(marker);
  document.body.appendChild(mirror);

  const borderLeft = Number.parseFloat(computed.borderLeftWidth) || 0;
  const borderTop = Number.parseFloat(computed.borderTopWidth) || 0;
  const markerLeft = marker.offsetLeft + borderLeft;
  const markerTop = marker.offsetTop + borderTop;
  const markerHeight = marker.offsetHeight;
  mirror.remove();

  const rect = textarea.getBoundingClientRect();
  const scaleX =
    scale ??
    (textarea.offsetWidth > 0 ? rect.width / textarea.offsetWidth : 1);
  const scaleY =
    scale ??
    (textarea.offsetHeight > 0 ? rect.height / textarea.offsetHeight : 1);
  const left = rect.left + (markerLeft - textarea.scrollLeft) * scaleX;
  const top = rect.top + (markerTop - textarea.scrollTop) * scaleY;
  const height = Math.max(1, markerHeight * scaleY);

  return { left, top, bottom: top + height, height };
}

export function markdownAutocomplete(
  node: HTMLTextAreaElement,
  initialParams: MarkdownAutocompleteParams
): { update: (next: MarkdownAutocompleteParams) => void; destroy: () => void } {
  let params = initialParams;
  let match: MentionMatch | null = null;
  let composing = false;
  let destroyed = false;
  let positionFrame: number | null = null;

  const controller = new MentionMenuController();
  const portal = document.createElement('div');
  portal.className = 'mention-autocomplete-portal';
  document.body.appendChild(portal);
  const menu = mount(MentionAutocompleteMenu, {
    target: portal,
    props: {
      controller,
      onChoose: (candidate: MentionCandidate) => choose(candidate)
    }
  });

  function syncAria(): void {
    node.setAttribute('aria-expanded', controller.open ? 'true' : 'false');
    if (controller.open) {
      node.setAttribute('aria-controls', controller.id);
      node.setAttribute('aria-activedescendant', `${controller.id}-option-${controller.activeIndex}`);
    } else {
      node.removeAttribute('aria-activedescendant');
      node.removeAttribute('aria-controls');
    }
  }

  function updatePosition(): void {
    if (!controller.open) {
      return;
    }
    const caret = node.selectionStart ?? node.value.length;
    const anchor = measureCaretAnchor(node, caret, params.scale);
    const menuEl = portal.querySelector<HTMLElement>('.mention-autocomplete');
    const menuRect = menuEl?.getBoundingClientRect();
    const width = menuRect !== undefined && menuRect.width > 0 ? menuRect.width : 260;
    const height =
      menuRect !== undefined && menuRect.height > 0
        ? menuRect.height
        : Math.min(248, controller.items.length * 34 + 8);
    controller.setPosition(
      clampMenuPosition(
        anchor,
        { width, height },
        { width: window.innerWidth, height: window.innerHeight }
      )
    );
  }

  function schedulePosition(): void {
    if (positionFrame !== null) {
      cancelAnimationFrame(positionFrame);
    }
    positionFrame = requestAnimationFrame(() => {
      positionFrame = null;
      updatePosition();
    });
  }

  function refresh(): void {
    if (destroyed || composing) {
      return;
    }
    const caret = node.selectionStart ?? node.value.length;
    const nextMatch = detectMention(node.value, caret);
    match = nextMatch;
    if (nextMatch === null) {
      controller.close();
      syncAria();
      return;
    }

    controller.setItems(
      buildMentionCandidates(nextMatch, params.files, params.tags, params.currentPath)
    );
    syncAria();
    if (controller.open) {
      void tick().then(() => {
        if (!destroyed && controller.open && match === nextMatch) {
          schedulePosition();
        }
      });
    }
  }

  function choose(candidate: MentionCandidate): void {
    const currentMatch = match;
    if (currentMatch === null || composing) {
      return;
    }
    const result = applyMentionCompletion(node.value, currentMatch, candidate);
    match = null;
    controller.close();
    syncAria();

    node.value = result.text;
    node.setSelectionRange(result.caret, result.caret);
    params.onApply(result.text);

    void tick().then(() => {
      if (destroyed || !node.isConnected) {
        return;
      }
      node.focus({ preventScroll: true });
      node.setSelectionRange(result.caret, result.caret);
    });
  }

  function handleInput(): void {
    if (composing) {
      return;
    }
    refresh();
  }

  function handleCompositionStart(): void {
    composing = true;
    controller.close();
    match = null;
    syncAria();
  }

  function handleCompositionEnd(): void {
    composing = false;
    queueMicrotask(() => {
      if (!destroyed) {
        refresh();
      }
    });
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (!controller.open) {
      return;
    }
    if (event.isComposing || composing || event.keyCode === 229) {
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopImmediatePropagation();
      controller.move(event.key === 'ArrowDown' ? 1 : -1);
      syncAria();
      return;
    }

    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      event.stopImmediatePropagation();
      const candidate = controller.items[controller.activeIndex];
      if (candidate !== undefined) {
        choose(candidate);
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      controller.close();
      match = null;
      syncAria();
      return;
    }

    if (
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight' ||
      event.key === 'Home' ||
      event.key === 'End'
    ) {
      controller.close();
      match = null;
      syncAria();
    }
  }

  function handlePointerDown(): void {
    if (controller.open) {
      controller.close();
      match = null;
      syncAria();
    }
  }

  function handleBlur(): void {
    controller.close();
    match = null;
    syncAria();
  }

  function handleViewportChange(): void {
    if (controller.open) {
      schedulePosition();
    }
  }

  node.setAttribute('aria-autocomplete', 'list');
  node.setAttribute('aria-expanded', 'false');
  node.addEventListener('input', handleInput);
  node.addEventListener('compositionstart', handleCompositionStart);
  node.addEventListener('compositionend', handleCompositionEnd);
  node.addEventListener('keydown', handleKeydown, true);
  node.addEventListener('pointerdown', handlePointerDown);
  node.addEventListener('blur', handleBlur);
  node.addEventListener('scroll', handleViewportChange);
  window.addEventListener('scroll', handleViewportChange, true);
  window.addEventListener('resize', handleViewportChange);

  return {
    update(next: MarkdownAutocompleteParams): void {
      const queryChanged =
        next.files !== params.files ||
        next.tags !== params.tags ||
        next.currentPath !== params.currentPath;
      params = next;
      if (controller.open) {
        if (queryChanged && match !== null) {
          controller.setItems(
            buildMentionCandidates(match, params.files, params.tags, params.currentPath)
          );
          syncAria();
        }
        schedulePosition();
      }
    },
    destroy(): void {
      destroyed = true;
      if (positionFrame !== null) {
        cancelAnimationFrame(positionFrame);
      }
      node.removeEventListener('input', handleInput);
      node.removeEventListener('compositionstart', handleCompositionStart);
      node.removeEventListener('compositionend', handleCompositionEnd);
      node.removeEventListener('keydown', handleKeydown, true);
      node.removeEventListener('pointerdown', handlePointerDown);
      node.removeEventListener('blur', handleBlur);
      node.removeEventListener('scroll', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('resize', handleViewportChange);
      void unmount(menu);
      portal.remove();
    }
  };
}
