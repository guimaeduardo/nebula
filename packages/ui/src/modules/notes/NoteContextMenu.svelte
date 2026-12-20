<script module lang="ts">
  import type { ContextMenuItem as CommonContextMenuItem } from '#lib/components/common/ContextMenu.svelte';

  export type ContextMenuItem = CommonContextMenuItem;
</script>

<script lang="ts">
  import ContextMenu from '#lib/components/common/ContextMenu.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';

  let {
    x,
    y,
    items,
    onClose
  }: {
    x: number;
    y: number;
    items: ContextMenuItem[];
    onClose: () => void;
  } = $props();
  const t = $derived(i18n.catalog);
</script>

<ContextMenu {x} {y} {items} {onClose} ariaLabel={t.notes.menuAria} />
