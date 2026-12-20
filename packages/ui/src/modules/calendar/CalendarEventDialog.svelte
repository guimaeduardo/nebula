<script lang="ts">
  import { untrack } from 'svelte';
  import type { CalendarEvent } from '@nebula/shared';
  import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
  import Modal from '#lib/components/common/Modal.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  interface Props {
    dateKey: string;
    event: CalendarEvent | null;
    onClose: () => void;
    onFeedback: (message: string, tone?: 'info' | 'error') => void;
  }

  let { dateKey, event, onClose, onFeedback }: Props = $props();

  const session = getWorkspaceController().session;
  const t = $derived(i18n.catalog);

  let titleDraft = $state(untrack(() => event?.title ?? ''));
  let dateDraft = $state(untrack(() => event?.date ?? dateKey));
  let timeDraft = $state(untrack(() => event?.time ?? ''));
  let notesDraft = $state(untrack(() => event?.notes ?? ''));
  let error = $state<string | null>(null);
  let confirmDelete = $state(false);

  function save(submitEvent: SubmitEvent): void {
    submitEvent.preventDefault();
    const title = titleDraft.trim();
    if (title.length === 0) {
      error = t.calendar.eventDialog.titleRequired;
      return;
    }
    const input = {
      title,
      date: dateDraft,
      time: timeDraft.trim().length > 0 ? timeDraft.trim() : null,
      notes: notesDraft.trim().length > 0 ? notesDraft.trim() : null
    };
    const result =
      event === null
        ? session.addCalendarEvent(input)
        : session.updateCalendarEvent(event.id, input);
    if (!result.ok) {
      error = result.message;
      return;
    }
    onFeedback(result.message, 'info');
    onClose();
  }

  function confirmDeleteEvent(): void {
    if (event === null) {
      return;
    }
    const result = session.deleteCalendarEvent(event.id);
    confirmDelete = false;
    if (!result.ok) {
      error = result.message;
      return;
    }
    onFeedback(result.message, 'info');
    onClose();
  }
</script>

{#if confirmDelete && event !== null}
  <ConfirmDialog
    title={t.calendar.eventDialog.deleteTitle}
    message={t.calendar.eventDialog.deleteMessage(event.title)}
    confirmLabel={t.calendar.eventDialog.deleteTitle}
    danger
    onConfirm={confirmDeleteEvent}
    onCancel={() => (confirmDelete = false)}
  />
{:else}
  <Modal title={event === null ? t.calendar.eventDialog.newTitle : t.calendar.eventDialog.editTitle} {onClose}>
    <form class="event-form" onsubmit={save}>
      <label class="field">
        <span class="field__label">{t.calendar.eventDialog.titleLabel}</span>
        <input
          class="field__input"
          type="text"
          maxlength="160"
          placeholder={t.calendar.eventDialog.titlePlaceholder}
          bind:value={titleDraft}
          oninput={() => (error = null)}
        />
      </label>

      <div class="field-row">
        <label class="field">
          <span class="field__label">{t.calendar.eventDialog.dateLabel}</span>
          <input class="field__input" type="date" required bind:value={dateDraft} />
        </label>
        <label class="field">
          <span class="field__label">{t.calendar.eventDialog.timeLabel}</span>
          <input class="field__input" type="time" bind:value={timeDraft} />
        </label>
      </div>

      <label class="field">
        <span class="field__label">{t.calendar.eventDialog.notesLabel}</span>
        <textarea
          class="field__input field__textarea"
          rows="4"
          maxlength="4000"
          placeholder={t.calendar.eventDialog.notesPlaceholder}
          bind:value={notesDraft}
        ></textarea>
      </label>

      {#if error}
        <p class="form-error" role="alert">{error}</p>
      {/if}

      <div class="form-actions">
        {#if event !== null}
          <button
            type="button"
            class="button button--danger"
            onclick={() => {
              error = null;
              confirmDelete = true;
            }}
          >
            {t.common.delete}
          </button>
        {/if}
        <span class="form-actions__spacer"></span>
        <button type="button" class="button" onclick={onClose}>{t.common.cancel}</button>
        <button type="submit" class="button button--primary">
          {event === null ? t.calendar.eventDialog.createSubmit : t.calendar.eventDialog.saveSubmit}
        </button>
      </div>
    </form>
  </Modal>
{/if}

<style>
  .event-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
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

  .field__textarea {
    min-height: 92px;
    padding: 8px 10px;
    resize: vertical;
    line-height: 1.5;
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
    align-items: center;
    gap: 8px;
    margin-top: 4px;
  }

  .form-actions__spacer {
    flex: 1 1 auto;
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

  .button:hover {
    background: var(--bg-hover);
  }

  .button--primary {
    border-color: var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  .button--danger {
    border-color: color-mix(in srgb, var(--danger) 55%, transparent);
    background: color-mix(in srgb, var(--danger) 12%, transparent);
    color: var(--danger);
  }

  @media (max-width: 520px) {
    .field-row {
      grid-template-columns: 1fr;
    }

    .form-actions {
      flex-wrap: wrap;
    }
  }
</style>
