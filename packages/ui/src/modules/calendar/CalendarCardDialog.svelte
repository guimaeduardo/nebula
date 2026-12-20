<script lang="ts">
  import { parseKanbanFile } from '@nebula/shared';
  import Modal from '#lib/components/common/Modal.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import { formatLongDate } from './calendarItems';

  interface Props {
    dateKey: string;
    onClose: () => void;
    onFeedback: (message: string, tone?: 'info' | 'error') => void;
  }

  interface KanbanTarget {
    path: string;
    title: string;
    columns: Array<{ id: string; title: string }>;
  }

  let { dateKey, onClose, onFeedback }: Props = $props();

  const session = getWorkspaceController().session;
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);

  let titleDraft = $state('');
  let kanbanPath = $state('');
  let columnId = $state('');
  let error = $state<string | null>(null);

  const targets = $derived.by((): KanbanTarget[] => {
    const files = session.snapshot.files;
    const result: KanbanTarget[] = [];
    for (const file of files) {
      if (file.kind !== 'kanban') {
        continue;
      }
      const raw = session.getSourceContent(file.path);
      if (raw === null) {
        continue;
      }
      try {
        const kanban = parseKanbanFile(JSON.parse(raw));
        if (kanban !== null && kanban.columns.length > 0) {
          result.push({
            path: file.path,
            title: kanban.title,
            columns: kanban.columns.map((column) => ({ id: column.id, title: column.title }))
          });
        }
      } catch {
        // Kanbans inválidos não são oferecidos como destino.
      }
    }
    return result.sort((a, b) =>
      a.title.localeCompare(b.title, locale, { sensitivity: 'base' })
    );
  });

  const selectedTarget = $derived(targets.find((target) => target.path === kanbanPath) ?? null);
  const hasKanban = $derived(targets.length > 0);

  $effect(() => {
    if (targets.length === 0) {
      if (kanbanPath !== '') {
        kanbanPath = '';
      }
      if (columnId !== '') {
        columnId = '';
      }
      return;
    }
    const current = targets.find((target) => target.path === kanbanPath);
    if (current === undefined) {
      const first = targets[0];
      if (first !== undefined) {
        kanbanPath = first.path;
        columnId = first.columns[0]?.id ?? '';
      }
      return;
    }
    if (!current.columns.some((column) => column.id === columnId)) {
      columnId = current.columns[0]?.id ?? '';
    }
  });

  function handleKanbanChange(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value;
    kanbanPath = value;
    const target = targets.find((entry) => entry.path === value);
    columnId = target?.columns[0]?.id ?? '';
    error = null;
  }

  function submit(submitEvent: SubmitEvent): void {
    submitEvent.preventDefault();
    const title = titleDraft.trim();
    if (title.length === 0) {
      error = t.calendar.cardDialog.titleRequired;
      return;
    }
    if (targets.length === 0) {
      error = t.calendar.kanbanRequired;
      return;
    }
    if (kanbanPath.length === 0 || columnId.length === 0) {
      error = t.calendar.cardDialog.selectRequired;
      return;
    }
    const result = session.createCardOnDate({ dateKey, kanbanPath, columnId, title });
    if (!result.ok) {
      error = result.message;
      return;
    }
    onFeedback(result.message, 'info');
    onClose();
  }
</script>

<Modal title={t.calendar.cardDialog.title} {onClose}>
  <form class="card-form" onsubmit={submit}>
    <p class="card-form__date">
      <span>{t.calendar.cardDialog.dueDateLabel}</span>
      <strong>{formatLongDate(dateKey, locale)}</strong>
    </p>

    {#if !hasKanban}
      <p class="card-form__empty" role="status">
        {t.calendar.cardDialog.emptyKanban}
      </p>
    {:else}
      <label class="field">
        <span class="field__label">{t.calendar.cardDialog.titleLabel}</span>
        <input
          class="field__input"
          type="text"
          placeholder={t.calendar.cardDialog.titlePlaceholder}
          bind:value={titleDraft}
          oninput={() => (error = null)}
        />
      </label>

      <div class="field-row">
        <label class="field">
          <span class="field__label">{t.calendar.cardDialog.kanbanLabel}</span>
          <select class="field__input" value={kanbanPath} onchange={handleKanbanChange}>
            {#each targets as target (target.path)}
              <option value={target.path}>{target.title}</option>
            {/each}
          </select>
        </label>
        <label class="field">
          <span class="field__label">{t.calendar.cardDialog.columnLabel}</span>
          <select class="field__input" bind:value={columnId}>
            {#each selectedTarget?.columns ?? [] as column (column.id)}
              <option value={column.id}>{column.title}</option>
            {/each}
          </select>
        </label>
      </div>
    {/if}

    {#if error}
      <p class="form-error" role="alert">{error}</p>
    {/if}

    <div class="form-actions">
      <button type="button" class="button" onclick={onClose}>{t.common.cancel}</button>
      <button type="submit" class="button button--primary" disabled={!hasKanban}>
        {t.calendar.cardDialog.createSubmit}
      </button>
    </div>
  </form>
</Modal>

<style>
  .card-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .card-form__date {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 9px 11px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-muted);
    font-size: 0.69rem;
  }

  .card-form__date strong {
    color: var(--text-primary);
    font-size: 0.78rem;
    font-weight: 600;
  }

  .card-form__empty {
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    border: 1px dashed var(--border-strong);
    color: var(--text-secondary);
    font-size: 0.76rem;
    line-height: 1.55;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .field-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 10px;
  }

  .field__label {
    color: var(--text-secondary);
    font-size: 0.72rem;
    font-weight: 600;
  }

  .field__input {
    width: 100%;
    min-height: 36px;
    padding: 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 0.8rem;
  }

  .field__input:focus {
    outline: none;
    border-color: var(--border-accent);
  }

  .form-error {
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--danger);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
    color: var(--danger);
    font-size: 0.74rem;
    line-height: 1.45;
  }

  .form-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 4px;
  }

  .button {
    min-height: 34px;
    padding: 0 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 0.76rem;
    font-weight: 600;
  }

  .button:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .button:disabled {
    opacity: 0.55;
  }

  .button--primary {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  @media (max-width: 520px) {
    .field-row {
      grid-template-columns: 1fr;
    }
  }
</style>
