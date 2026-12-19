<script module lang="ts">
  import type { ContextMenuItem as CommonContextMenuItem } from '#lib/components/common/ContextMenu.svelte';

  export type ContextMenuItem = CommonContextMenuItem;
</script>

<script lang="ts">
  import ContextMenu from '#lib/components/common/ContextMenu.svelte';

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
</script>

<ContextMenu {x} {y} {items} {onClose} ariaLabel="Ações da seleção" />
