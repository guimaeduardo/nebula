<script lang="ts">
  import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';

  interface Props {
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel?: string;
    danger?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
  }

  let {
    title,
    message,
    confirmLabel,
    cancelLabel = 'Cancelar',
    danger = false,
    onConfirm,
    onCancel
  }: Props = $props();
</script>

<ConfirmDialog
  {title}
  {message}
  {confirmLabel}
  {cancelLabel}
  {danger}
  {onConfirm}
  {onCancel}
/>
