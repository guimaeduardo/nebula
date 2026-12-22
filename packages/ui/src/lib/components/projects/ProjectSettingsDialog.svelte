<script lang="ts">
  import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
  import Modal from '#lib/components/common/Modal.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import LanguageSelector from '#lib/components/common/LanguageSelector.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import { chooseNextProject } from '#lib/workspace/projectDeletion.ts';
  import type { DeleteProjectFailure } from '#lib/workspace/workspace.svelte.ts';
  import ProjectForm, { type ProjectFormValues } from './ProjectForm.svelte';

  interface Props {
    onClose: () => void;
  }

  interface PendingDelete {
    slug: string;
    name: string;
    nextName: string | null;
  }

  let { onClose }: Props = $props();
  const workspace = getWorkspaceController();
  const t = $derived(i18n.catalog);
  const project = $derived(workspace.activeProject);
  const canDelete = $derived(workspace.projects.length > 1);

  let pendingDelete = $state<PendingDelete | null>(null);
  let deleting = $state(false);
  let deleteFailure = $state<DeleteProjectFailure | null>(null);
  const deleteError = $derived(
    pendingDelete !== null && deleteFailure !== null
      ? t.sector.deleteErrors[deleteFailure]
      : null
  );

  function handleSubmit(values: ProjectFormValues): void {
    if (!project) {
      return;
    }
    const updated = workspace.updateProject(project.slug, {
      name: values.name,
      icon: values.icon,
      color: values.color,
      theme: values.theme
    });
    if (updated) {
      onClose();
    }
  }

  function openDeleteConfirm(): void {
    if (!project || !canDelete) {
      return;
    }
    const next = chooseNextProject(workspace.projects, project.slug);
    pendingDelete = {
      slug: project.slug,
      name: project.manifest.name,
      nextName: next?.manifest.name ?? null
    };
    deleteFailure = null;
  }

  function cancelDelete(): void {
    if (deleting) {
      return;
    }
    pendingDelete = null;
    deleteFailure = null;
  }

  async function confirmDelete(): Promise<void> {
    const target = pendingDelete;
    if (target === null || deleting) {
      return;
    }
    deleting = true;
    deleteFailure = null;
    const result = await workspace.deleteProject(target.slug);
    deleting = false;
    if (result.ok) {
      pendingDelete = null;
      onClose();
      return;
    }
    deleteFailure = result.reason;
  }
</script>

{#if pendingDelete}
  <ConfirmDialog
    title={t.sector.deleteConfirmTitle}
    message={`${t.sector.deleteConfirmMessage(pendingDelete.name)}${
      pendingDelete.nextName !== null
        ? ` ${t.sector.deleteConfirmNext(pendingDelete.nextName)}`
        : ''
    }`}
    confirmLabel={deleting ? t.sector.deleting : t.sector.deleteConfirmAction}
    danger
    busy={deleting}
    error={deleteError}
    onConfirm={() => void confirmDelete()}
    onCancel={cancelDelete}
  />
{:else if project}
  <Modal title={t.sector.settings} {onClose}>
    <div class="settings">
      <div class="settings__meta">
        <span class="settings__meta-icon"><Icon name="folder" size={15} /></span>
        <div>
          <strong>{project.manifest.name}</strong>
          <code>projetos/{project.slug}/project.json</code>
        </div>
      </div>

      <LanguageSelector />

      <ProjectForm
        submitLabel={t.common.saveChanges}
        busy={workspace.busy}
        error={workspace.operationError}
        initial={{
          name: project.manifest.name,
          icon: project.manifest.icon,
          color: project.manifest.color,
          theme: project.manifest.theme
        }}
        showExample={false}
        showThemeOverride
        onSubmit={handleSubmit}
        onCancel={onClose}
      />

      <section class="danger-zone" aria-labelledby="sector-danger-title">
        <div class="danger-zone__copy">
          <h3 id="sector-danger-title" class="danger-zone__title">
            {t.sector.dangerZone}
          </h3>
          <p class="danger-zone__text">{t.sector.deleteDescription}</p>
        </div>
        <button
          type="button"
          class="danger-zone__button"
          disabled={!canDelete || workspace.busy}
          onclick={openDeleteConfirm}
        >
          {t.sector.deleteButton}
        </button>
        {#if !canDelete}
          <p class="danger-zone__hint">{t.sector.deleteLastHint}</p>
        {/if}
      </section>
    </div>
  </Modal>
{/if}

<style>
  .settings {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .settings__meta {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
  }

  .settings__meta-icon {
    display: inline-flex;
    color: var(--accent);
  }

  .settings__meta div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .settings__meta strong {
    font-size: 0.82rem;
    font-weight: 620;
  }

  .settings__meta code {
    overflow-wrap: anywhere;
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.7rem;
  }

  .danger-zone {
    display: grid;
    gap: 10px;
    padding: 14px;
    border-radius: var(--radius-sm);
    border: 1px solid color-mix(in srgb, var(--danger) 40%, transparent);
    background: color-mix(in srgb, var(--danger) 6%, transparent);
  }

  .danger-zone__copy {
    display: grid;
    gap: 4px;
  }

  .danger-zone__title {
    color: var(--danger);
    font-size: 0.82rem;
    font-weight: 650;
  }

  .danger-zone__text,
  .danger-zone__hint {
    color: var(--text-secondary);
    font-size: 0.76rem;
    line-height: 1.5;
    text-wrap: pretty;
  }

  .danger-zone__hint {
    color: var(--text-muted);
  }

  .danger-zone__button {
    justify-self: start;
    height: 34px;
    padding: 0 13px;
    border-radius: var(--radius-sm);
    border: 1px solid color-mix(in srgb, var(--danger) 55%, transparent);
    background: color-mix(in srgb, var(--danger) 14%, transparent);
    color: var(--danger);
    font-size: 0.78rem;
    font-weight: 620;
  }

  .danger-zone__button:hover:not(:disabled) {
    background: color-mix(in srgb, var(--danger) 22%, transparent);
  }

  .danger-zone__button:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
</style>
