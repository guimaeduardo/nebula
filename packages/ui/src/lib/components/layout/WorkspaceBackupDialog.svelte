<script lang="ts">
  import {
    BACKUP_ARCHIVE_LIMITS,
    type BackupImportMode,
    type BackupImportSummary
  } from '@nebula/shared';
  import { saveBackupFile } from '#lib/backup/backupActions.ts';
  import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
  import Modal from '#lib/components/common/Modal.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  interface Props {
    onClose: () => void;
  }

  let { onClose }: Props = $props();

  const workspace = getWorkspaceController();
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);

  let fileInput = $state<HTMLInputElement | null>(null);
  let selectedFile = $state<File | null>(null);
  let mode = $state<BackupImportMode>('merge');
  let exporting = $state(false);
  let importing = $state(false);
  let confirmReplace = $state(false);
  let exportResult = $state<{ kind: 'saved'; fileName: string } | { kind: 'canceled' } | null>(
    null
  );
  let exportError = $state<string | null>(null);
  let importSummary = $state<BackupImportSummary | null>(null);
  let importError = $state<string | null>(null);

  const busy = $derived(exporting || importing || workspace.busy);
  const available = $derived(
    workspace.phase !== 'loading' && workspace.phase !== 'unavailable'
  );

  function describeError(error: unknown, fallback: string): string {
    return error instanceof Error && error.message.length > 0 ? error.message : fallback;
  }

  function close(): void {
    if (!busy) {
      onClose();
    }
  }

  async function exportBackup(): Promise<void> {
    if (busy || !available) {
      return;
    }
    exporting = true;
    exportResult = null;
    exportError = null;
    try {
      const { blob, fileName } = await workspace.exportBackup();
      const saved = await saveBackupFile(blob, fileName);
      exportResult = saved ? { kind: 'saved', fileName } : { kind: 'canceled' };
    } catch (error) {
      exportError = describeError(error, t.backup.exportError);
    } finally {
      exporting = false;
    }
  }

  function clearImportFeedback(): void {
    importSummary = null;
    importError = null;
  }

  function handleFileChange(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    clearImportFeedback();
    if (file !== null && file.size > BACKUP_ARCHIVE_LIMITS.maxArchiveBytes) {
      selectedFile = null;
      importError = t.backup.fileTooLarge;
      input.value = '';
      return;
    }
    selectedFile = file;
  }

  function requestImport(): void {
    if (selectedFile === null || busy || !available) {
      return;
    }
    if (mode === 'replace') {
      confirmReplace = true;
      return;
    }
    void runImport();
  }

  async function runImport(): Promise<void> {
    const file = selectedFile;
    if (file === null || importing) {
      return;
    }
    confirmReplace = false;
    importing = true;
    importSummary = null;
    importError = null;
    try {
      const archive = await file.arrayBuffer();
      importSummary = await workspace.importBackup(archive, mode);
      selectedFile = null;
      if (fileInput !== null) {
        fileInput.value = '';
      }
    } catch (error) {
      importError = describeError(error, t.backup.importError);
    } finally {
      importing = false;
    }
  }
</script>

{#if confirmReplace && selectedFile}
  <ConfirmDialog
    title={t.backup.replaceConfirmTitle}
    message={t.backup.replaceConfirmMessage(selectedFile.name)}
    confirmLabel={t.backup.replaceConfirmAction}
    danger
    busy={importing}
    error={importError}
    onConfirm={() => void runImport()}
    onCancel={() => {
      if (!importing) {
        confirmReplace = false;
      }
    }}
  />
{:else}
  <Modal title={t.backup.title} onClose={close}>
    <div class="backup">
      <section class="backup__section" aria-labelledby="backup-export-title">
        <div class="backup__copy">
          <h3 id="backup-export-title" class="backup__heading">
            <Icon name="archive" size={15} />
            {t.backup.exportTitle}
          </h3>
          <p>{t.backup.exportText}</p>
        </div>
        <button
          type="button"
          class="backup__button backup__button--primary"
          disabled={busy || !available}
          aria-busy={exporting}
          onclick={() => void exportBackup()}
        >
          {exporting ? t.backup.exporting : t.backup.exportButton}
        </button>
        {#if exportResult}
          <p class="backup__message" role="status">
            {exportResult.kind === 'saved'
              ? t.backup.exportDone(exportResult.fileName)
              : t.backup.exportCanceled}
          </p>
        {/if}
        {#if exportError}
          <p class="backup__error" role="alert">{exportError}</p>
        {/if}
      </section>

      <section class="backup__section" aria-labelledby="backup-import-title">
        <div class="backup__copy">
          <h3 id="backup-import-title" class="backup__heading">
            <Icon name="refresh" size={15} />
            {t.backup.importTitle}
          </h3>
          <p>{t.backup.importText}</p>
        </div>

        <input
          bind:this={fileInput}
          class="backup__file-input"
          type="file"
          accept=".zip,application/zip,application/x-zip-compressed"
          aria-label={t.backup.fileInputAria}
          onchange={handleFileChange}
        />
        <div class="backup__file-row">
          <button
            type="button"
            class="backup__button"
            disabled={busy || !available}
            onclick={() => fileInput?.click()}
          >
            {t.backup.chooseFile}
          </button>
          <span class="backup__file-name" title={selectedFile?.name}>
            {selectedFile?.name ?? t.backup.noFile}
          </span>
        </div>

        <div class="backup__modes" role="radiogroup" aria-label={t.backup.modeLabel}>
          <label class="backup__mode" class:backup__mode--selected={mode === 'merge'}>
            <input
              type="radio"
              name="backup-import-mode"
              value="merge"
              bind:group={mode}
              disabled={busy}
            />
            <span>
              <strong>{t.backup.modeMerge}</strong>
              <small>{t.backup.modeMergeHint}</small>
            </span>
          </label>
          <label class="backup__mode" class:backup__mode--selected={mode === 'replace'}>
            <input
              type="radio"
              name="backup-import-mode"
              value="replace"
              bind:group={mode}
              disabled={busy}
            />
            <span>
              <strong>{t.backup.modeReplace}</strong>
              <small>{t.backup.modeReplaceHint}</small>
            </span>
          </label>
        </div>

        <button
          type="button"
          class="backup__button backup__button--primary"
          disabled={busy || !available || selectedFile === null}
          aria-busy={importing}
          onclick={requestImport}
        >
          {importing ? t.backup.importing : t.backup.importButton}
        </button>

        {#if importSummary}
          <p class="backup__message" role="status">
            {t.backup.importDone(
              formatNumber(importSummary.filesAdded, locale),
              formatNumber(importSummary.filesUpdated, locale),
              formatNumber(importSummary.filesRemoved, locale)
            )}
          </p>
        {/if}
        {#if importError}
          <p class="backup__error" role="alert">{importError}</p>
        {/if}
      </section>
    </div>
  </Modal>
{/if}

<style>
  .backup {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .backup__section {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding: 14px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
  }

  .backup__section + .backup__section {
    padding-top: 16px;
  }

  .backup__copy {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .backup__copy p {
    color: var(--text-secondary);
    font-size: 0.76rem;
    line-height: 1.5;
    text-wrap: pretty;
  }

  .backup__heading {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--text-primary);
    font-size: 0.82rem;
    font-weight: 650;
  }

  .backup__heading :global(svg) {
    color: var(--accent);
  }

  .backup__file-input {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }

  .backup__file-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    max-width: 100%;
  }

  .backup__file-name {
    min-width: 0;
    overflow: hidden;
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.69rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .backup__modes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    width: 100%;
  }

  .backup__mode {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 9px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    cursor: pointer;
  }

  .backup__mode--selected {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
  }

  .backup__mode:has(input:focus-visible) {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  .backup__mode input {
    margin-top: 2px;
    accent-color: var(--accent);
  }

  .backup__mode span {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .backup__mode strong {
    font-size: 0.75rem;
    font-weight: 640;
  }

  .backup__mode small {
    color: var(--text-muted);
    font-size: 0.67rem;
    line-height: 1.4;
  }

  .backup__button {
    min-height: 34px;
    padding: 0 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.76rem;
    font-weight: 610;
    cursor: pointer;
  }

  .backup__button:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .backup__button--primary {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  .backup__button:disabled {
    cursor: not-allowed;
    opacity: 0.58;
  }

  .backup__message,
  .backup__error {
    margin: 0;
    font-size: 0.72rem;
    line-height: 1.45;
  }

  .backup__message {
    color: var(--success);
  }

  .backup__error {
    color: var(--danger);
  }

  @media (max-width: 520px) {
    .backup__modes {
      grid-template-columns: 1fr;
    }
  }
</style>
