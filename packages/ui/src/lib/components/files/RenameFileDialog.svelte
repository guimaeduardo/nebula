<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import {
    FILE_NAME_MAX_LENGTH,
    composeFileNameForRename,
    splitFileNameForRename,
    type ProjectFileKind
  } from '@nebula/shared';
  import Modal from '#lib/components/common/Modal.svelte';

  interface Props {
    path: string;
    kind: ProjectFileKind;
    busy: boolean;
    error: string | null;
    onConfirm: (baseName: string) => void;
    onCancel: () => void;
    onInput: () => void;
  }

  let { path, kind, busy, error, onConfirm, onCancel, onInput }: Props = $props();

  function fileNameFromPath(value: string): string {
    const slash = value.lastIndexOf('/');
    return slash === -1 ? value : value.slice(slash + 1);
  }

  const fileName = $derived(fileNameFromPath(path));
  const parts = $derived(splitFileNameForRename(fileName, kind));
  const suffix = $derived(parts?.suffix ?? '');

  let baseName = $state(
    untrack(() => splitFileNameForRename(fileNameFromPath(path), kind)?.baseName ?? '')
  );
  let inputEl = $state<HTMLInputElement | null>(null);

  const validationMessage = $derived.by(() => {
    if (baseName.trim().length === 0) {
      return 'O nome não pode ficar vazio.';
    }
    if (parts === null || composeFileNameForRename(parts, baseName) === null) {
      return 'Use um nome sem separadores ou caracteres inválidos.';
    }
    return null;
  });

  const displayError = $derived(error ?? validationMessage);
  const canSubmit = $derived(!busy && validationMessage === null);

  function handleSubmit(event: SubmitEvent): void {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    onConfirm(baseName);
  }

  function close(): void {
    if (!busy) {
      onCancel();
    }
  }

  onMount(() => {
    inputEl?.focus();
    inputEl?.select();
  });
</script>

<Modal title="Renomear arquivo" onClose={close}>
  <form class="rename-form" onsubmit={handleSubmit}>
    <div class="field">
      <label class="field__label" for="rename-file-name">Novo nome</label>
      <div class="name-field" class:name-field--error={displayError !== null}>
        <input
          id="rename-file-name"
          class="name-field__input"
          type="text"
          autocomplete="off"
          spellcheck={false}
          maxlength={FILE_NAME_MAX_LENGTH}
          aria-invalid={displayError !== null ? 'true' : undefined}
          bind:this={inputEl}
          value={baseName}
          oninput={(event) => {
            baseName = event.currentTarget.value;
            onInput();
          }}
        />
        <span class="name-field__suffix" title="Extensão preservada">{suffix}</span>
      </div>
      <p class="field__hint">A extensão é preservada automaticamente.</p>
    </div>

    {#if displayError}
      <p class="form-error" role="alert">{displayError}</p>
    {/if}

    <div class="form-actions">
      <button type="button" class="button button--ghost" disabled={busy} onclick={onCancel}>
        Cancelar
      </button>
      <button type="submit" class="button button--primary" disabled={!canSubmit} aria-busy={busy}>
        {busy ? 'A renomear…' : 'Renomear'}
      </button>
    </div>
  </form>
</Modal>

<style>
  .rename-form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
  }

  .field__label {
    font-size: 0.78rem;
    font-weight: 620;
    color: var(--text-secondary);
  }

  .field__hint {
    color: var(--text-muted);
    font-size: 0.72rem;
    line-height: 1.45;
  }

  .name-field {
    display: flex;
    align-items: stretch;
    min-width: 0;
    overflow: hidden;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    transition: border-color var(--transition-fast);
  }

  .name-field:focus-within {
    border-color: var(--accent);
  }

  .name-field--error {
    border-color: var(--danger);
  }

  .name-field__input {
    flex: 1 1 auto;
    min-width: 0;
    height: 38px;
    padding: 0 11px;
    border: 0;
    background: transparent;
    color: var(--text-primary);
    font-size: 0.86rem;
    outline: none;
  }

  .name-field__suffix {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    padding: 0 11px;
    border-left: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.76rem;
    white-space: nowrap;
  }

  .form-error {
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--danger);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
    color: var(--danger);
    font-size: 0.78rem;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }

  .form-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding-top: 2px;
  }

  .button {
    height: 36px;
    padding: 0 14px;
    border-radius: var(--radius-sm);
    border: 1px solid transparent;
    font-size: 0.82rem;
    font-weight: 600;
    transition:
      background var(--transition-fast),
      border-color var(--transition-fast);
  }

  .button:disabled {
    opacity: 0.6;
  }

  .button--primary {
    background: var(--accent);
    color: var(--accent-contrast);
  }

  .button--primary:hover:not(:disabled) {
    background: var(--accent-hover);
  }

  .button--ghost {
    border-color: var(--border-strong);
    background: transparent;
    color: var(--text-secondary);
  }

  .button--ghost:hover:not(:disabled) {
    background: var(--bg-hover);
  }
</style>
