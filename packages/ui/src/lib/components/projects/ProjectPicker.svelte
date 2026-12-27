<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import Modal from '#lib/components/common/Modal.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import ProjectForm, { type ProjectFormValues } from './ProjectForm.svelte';

  const workspace = getWorkspaceController();
  const t = $derived(i18n.catalog);

  let showCreate = $state(false);
  let selectingSlug = $state<string | null>(null);

  async function handleSelect(slug: string): Promise<void> {
    if (workspace.busy) {
      return;
    }
    selectingSlug = slug;
    try {
      await workspace.selectProject(slug);
    } finally {
      selectingSlug = null;
    }
  }

  async function handleCreate(values: ProjectFormValues): Promise<void> {
    const created = await workspace.createProject({
      name: values.name,
      icon: values.icon,
      color: values.color,
      theme: values.theme,
      withExample: values.withExample
    });
    if (created) {
      showCreate = false;
    }
  }

  function openCreate(): void {
    workspace.dismissNotice();
    showCreate = true;
  }
</script>

<section class="picker" aria-labelledby="picker-title">
  <div class="picker__intro">
    <span class="picker__eyebrow"><Icon name="layers" size={14} /> {t.sector.pickerEyebrow}</span>
    <h1 id="picker-title" class="picker__title">{t.sector.pickerTitle}</h1>
    <p class="picker__text">
      {t.sector.pickerDescription}
      <code>settings.json</code>.
    </p>
  </div>

  {#if workspace.operationError}
    <p class="picker__error" role="alert">{workspace.operationError}</p>
  {/if}
  {#if workspace.warnings.length > 0}
    <div class="picker__warnings" role="status">
      <Icon name="warning" size={16} />
      <ul>
        {#each workspace.warnings as warning (warning)}
          <li>{warning}</li>
        {/each}
      </ul>
    </div>
  {/if}

  <ul class="project-list">
    {#each workspace.projects as project (project.slug)}
      <li>
        <button
          type="button"
          class="project-card"
          disabled={workspace.busy}
          onclick={() => handleSelect(project.slug)}
        >
          <span
            class="project-card__avatar"
            style:background={project.manifest.color ?? 'var(--bg-accent-soft)'}
            style:color={project.manifest.color ? 'var(--accent-contrast)' : 'var(--accent)'}
            aria-hidden="true"
          >
            {project.manifest.icon ?? project.manifest.name.charAt(0).toUpperCase()}
          </span>
          <span class="project-card__text">
            <strong>{project.manifest.name}</strong>
            <small>projetos/{project.slug}</small>
          </span>
          <span class="project-card__action">
            {selectingSlug === project.slug ? t.common.opening : t.common.open}
          </span>
        </button>
      </li>
    {/each}
  </ul>

  <button type="button" class="new-project" onclick={openCreate}>
    <span class="new-project__icon"><Icon name="plus" size={16} /></span>
    <span>
      <strong>{t.sector.create}</strong>
      <small>{t.sector.newHint}</small>
    </span>
  </button>

  <p class="picker__footnote">
    {#if workspace.workspaceLabel}
      {t.sector.rootLabel} <code>{workspace.workspaceLabel}</code>
    {:else}
      {t.projectPicker.rootFallback}
    {/if}
  </p>
</section>

{#if showCreate}
  <Modal title={t.sector.create} onClose={() => (showCreate = false)}>
    <ProjectForm
      submitLabel={t.sector.createSubmit}
      busy={workspace.busy}
      error={workspace.operationError}
      showExample
      showThemeOverride
      onSubmit={handleCreate}
      onCancel={() => (showCreate = false)}
    />
  </Modal>
{/if}

<style>
  .picker {
    width: min(100%, 640px);
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .picker__intro {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .picker__eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    align-self: flex-start;
    padding: 5px 10px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    color: var(--accent);
    font-size: 0.7rem;
    font-weight: 650;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .picker__title {
    font-size: clamp(1.6rem, 3vw, 2.15rem);
    font-weight: 690;
    line-height: 1.15;
    letter-spacing: -0.025em;
  }

  .picker__text {
    max-width: 56ch;
    color: var(--text-secondary);
    font-size: 0.9rem;
    line-height: 1.65;
  }

  code {
    font-family: var(--font-mono);
    font-size: 0.86em;
    color: var(--text-secondary);
  }

  .picker__error {
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--danger);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
    color: var(--danger);
    font-size: 0.78rem;
    line-height: 1.45;
  }

  .picker__warnings {
    display: flex;
    align-items: flex-start;
    gap: 9px;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--warning);
    background: color-mix(in srgb, var(--warning) 9%, transparent);
    color: var(--warning);
    font-size: 0.76rem;
    line-height: 1.5;
  }

  .picker__warnings ul {
    margin: 0;
    padding-left: 16px;
  }

  .project-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    list-style: none;
  }

  .project-card {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    text-align: left;
    transition:
      border-color var(--transition-fast),
      background var(--transition-fast);
  }

  .project-card:hover:not(:disabled) {
    border-color: var(--border-accent);
    background: var(--bg-hover);
  }

  .project-card:disabled {
    opacity: 0.7;
  }

  .project-card__avatar {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    font-size: 1rem;
    font-weight: 700;
  }

  .project-card__text {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .project-card__text strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.9rem;
    font-weight: 630;
  }

  .project-card__text small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.7rem;
  }

  .project-card__action {
    flex: 0 0 auto;
    color: var(--accent);
    font-size: 0.76rem;
    font-weight: 620;
  }

  .new-project {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px;
    border-radius: var(--radius-md);
    border: 1px dashed var(--border-strong);
    background: transparent;
    color: var(--text-primary);
    text-align: left;
    transition:
      border-color var(--transition-fast),
      background var(--transition-fast);
  }

  .new-project:hover {
    border-color: var(--accent);
    background: var(--bg-accent-soft);
  }

  .new-project__icon {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    color: var(--accent);
  }

  .new-project strong {
    display: block;
    font-size: 0.84rem;
    font-weight: 620;
  }

  .new-project small {
    display: block;
    margin-top: 2px;
    color: var(--text-muted);
    font-size: 0.72rem;
  }

  .picker__footnote {
    color: var(--text-muted);
    font-size: 0.72rem;
    overflow-wrap: anywhere;
  }
</style>
