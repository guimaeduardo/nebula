<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { FILE_NAME_MAX_LENGTH } from '@nebula/shared';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';

  interface Props {
    initialValue: string;
    suffix: string;
    label: string;
    busy: boolean;
    error: string | null;
    compose: (baseName: string) => string | null;
    onConfirm: (baseName: string) => void;
    onCancel: () => void;
    onInput: () => void;
  }

  let {
    initialValue,
    suffix,
    label,
    busy,
    error,
    compose,
    onConfirm,
    onCancel,
    onInput
  }: Props = $props();

  const t = $derived(i18n.catalog);
  let value = $state(untrack(() => initialValue));
  let attempted = $state(false);
  let inputEl = $state<HTMLInputElement | null>(null);

  const validationMessage = $derived.by(() => {
    if (value.trim().length === 0) {
      return t.fileTree.nameEmpty;
    }
    if (compose(value) === null) {
      return t.fileTree.nameInvalid;
    }
    return null;
  });

  const displayError = $derived(error ?? (attempted ? validationMessage : null));
  const canSubmit = $derived(!busy && validationMessage === null);

  function handleSubmit(event: SubmitEvent): void {
    event.preventDefault();
    attempted = true;
    if (!canSubmit) {
      inputEl?.focus({ preventScroll: true });
      return;
    }
    onConfirm(value);
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      if (!busy) {
        onCancel();
      }
    }
  }

  function handleInput(event: Event): void {
    value = (event.currentTarget as HTMLInputElement).value;
    attempted = true;
    onInput();
  }

  function handleBlur(): void {
    onCancel();
  }

  onMount(() => {
    inputEl?.focus({ preventScroll: true });
    inputEl?.select();
  });

  $effect(() => {
    if (error !== null && inputEl !== null && document.activeElement !== inputEl) {
      inputEl.focus({ preventScroll: true });
    }
  });
</script>

<form class="inline-editor" onsubmit={handleSubmit}>
  <div class="inline-editor__field" class:inline-editor__field--error={displayError !== null}>
    <input
      class="inline-editor__input"
      type="text"
      autocomplete="off"
      spellcheck={false}
      maxlength={FILE_NAME_MAX_LENGTH}
      readonly={busy}
      aria-busy={busy || undefined}
      aria-label={label}
      aria-invalid={displayError !== null ? 'true' : undefined}
      bind:this={inputEl}
      value={value}
      oninput={handleInput}
      onkeydown={handleKeydown}
      onblur={handleBlur}
    />
    {#if suffix}
      <span class="inline-editor__suffix" aria-hidden="true">{suffix}</span>
    {/if}
  </div>
  {#if displayError}
    <p class="inline-editor__error" role="alert">{displayError}</p>
  {/if}
</form>

<style>
  .inline-editor {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .inline-editor__field {
    display: flex;
    align-items: stretch;
    min-width: 0;
    height: 27px;
    overflow: hidden;
    border: 1px solid var(--border-accent);
    border-radius: var(--radius-xs);
    background: var(--bg-input);
    transition: border-color var(--transition-fast);
  }

  .inline-editor__field:focus-within {
    border-color: var(--accent);
  }

  .inline-editor__field--error {
    border-color: var(--danger);
  }

  .inline-editor__input {
    flex: 1 1 auto;
    min-width: 0;
    padding: 0 7px;
    border: 0;
    background: transparent;
    color: var(--text-primary);
    font: inherit;
    font-size: 0.78rem;
    outline: none;
  }

  .inline-editor__input:read-only {
    color: var(--text-secondary);
  }

  .inline-editor__suffix {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    padding: 0 6px;
    border-left: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.66rem;
    white-space: nowrap;
  }

  .inline-editor__error {
    margin: 0;
    color: var(--danger);
    font-size: 0.68rem;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }
</style>
