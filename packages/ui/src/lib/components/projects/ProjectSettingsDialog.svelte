<script lang="ts">
  import Modal from '#lib/components/common/Modal.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import LanguageSelector from '#lib/components/common/LanguageSelector.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import ProjectForm, { type ProjectFormValues } from './ProjectForm.svelte';

  interface Props {
    onClose: () => void;
  }

  let { onClose }: Props = $props();
  const workspace = getWorkspaceController();
  const t = $derived(i18n.catalog);
  const project = $derived(workspace.activeProject);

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
</script>

{#if project}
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
</style>
