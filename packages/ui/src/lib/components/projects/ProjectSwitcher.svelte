<script lang="ts">
  import Modal from '#lib/components/common/Modal.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import ProjectForm, { type ProjectFormValues } from './ProjectForm.svelte';
  import ProjectSettingsDialog from './ProjectSettingsDialog.svelte';

  const workspace = getWorkspaceController();
  const t = $derived(i18n.catalog);

  let open = $state(false);
  let container: HTMLDivElement | null = $state(null);
  let showCreate = $state(false);
  let showSettings = $state(false);

  const disabled = $derived(
    workspace.phase === 'loading' ||
      workspace.phase === 'onboarding' ||
      workspace.phase === 'unavailable'
  );

  const label = $derived(
    workspace.activeProject?.manifest.name ??
      (workspace.projects.length > 0 ? t.sector.select : t.sector.none)
  );

  async function choose(slug: string): Promise<void> {
    if (workspace.busy) {
      return;
    }
    const opened = await workspace.selectProject(slug);
    if (opened) {
      open = false;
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
      open = false;
    }
  }

  function openCreate(): void {
    workspace.dismissNotice();
    open = false;
    showCreate = true;
  }

  function openSettings(): void {
    workspace.dismissNotice();
    open = false;
    showSettings = true;
  }

  function handleWindowClick(event: MouseEvent): void {
    if (!open || container === null) {
      return;
    }
    if (event.target instanceof Node && !container.contains(event.target)) {
      open = false;
    }
  }

  function handleWindowKeydown(event: KeyboardEvent): void {
    if (open && event.key === 'Escape') {
      open = false;
    }
  }
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleWindowKeydown} />

<div class="switcher" bind:this={container}>
  <button
    type="button"
    class="project-switcher"
    disabled={disabled}
    aria-haspopup="menu"
    aria-expanded={open}
    title={disabled ? t.sector.unavailable : t.sector.select}
    onclick={() => (open = !open)}
    oncontextmenu={(event) => event.preventDefault()}
  >
    {#if workspace.activeProject?.manifest.icon}
      <span class="project-switcher__icon" aria-hidden="true">{workspace.activeProject.manifest.icon}</span>
    {:else}
      <Icon name="layers" size={16} />
    {/if}
    <span class="project-switcher__label">{label}</span>
    <Icon name="chevron-down" size={14} />
  </button>

  {#if open}
    <div
      class="menu"
      role="menu"
      tabindex="-1"
      aria-label={t.sector.menuLabel}
      oncontextmenu={(event) => event.preventDefault()}
    >
      <p class="menu__heading">{t.sector.heading}</p>
      <div class="menu__list">
        {#each workspace.projects as project (project.slug)}
          <button
            type="button"
            class="menu__item"
            class:menu__item--active={workspace.activeProject?.slug === project.slug}
            role="menuitemradio"
            aria-checked={workspace.activeProject?.slug === project.slug}
            disabled={workspace.busy}
            onclick={() => choose(project.slug)}
          >
            <span
              class="menu__avatar"
              style:background={project.manifest.color ?? 'var(--bg-accent-soft)'}
              style:color={project.manifest.color ? 'var(--accent-contrast)' : 'var(--accent)'}
              aria-hidden="true"
            >
              {project.manifest.icon ?? project.manifest.name.charAt(0).toUpperCase()}
            </span>
            <span class="menu__text">
              <strong>{project.manifest.name}</strong>
              <small>{project.slug}</small>
            </span>
            {#if workspace.activeProject?.slug === project.slug}
              <span class="menu__check" aria-hidden="true"><Icon name="check" size={15} /></span>
            {/if}
          </button>
        {/each}
      </div>

      <div class="menu__divider"></div>

      <button type="button" class="menu__action" role="menuitem" onclick={openCreate}>
        <Icon name="plus" size={15} />
        <span>{t.sector.create}</span>
      </button>
      {#if workspace.activeProject}
        <button type="button" class="menu__action" role="menuitem" onclick={openSettings}>
          <Icon name="sliders" size={15} />
          <span>{t.sector.settings}</span>
        </button>
      {/if}
    </div>
  {/if}
</div>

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

{#if showSettings && workspace.activeProject}
  <ProjectSettingsDialog onClose={() => (showSettings = false)} />
{/if}

<style>
  .switcher {
    position: relative;
  }

  .project-switcher {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 34px;
    padding: 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 0.82rem;
    font-weight: 550;
    white-space: nowrap;
    transition:
      border-color var(--transition-fast),
      background var(--transition-fast);
  }

  .project-switcher:hover:not(:disabled) {
    border-color: var(--border-strong);
    background: var(--bg-hover);
  }

  .project-switcher:disabled {
    opacity: 0.78;
  }

  .project-switcher__icon {
    font-size: 0.92rem;
    line-height: 1;
  }

  .project-switcher__label {
    max-width: 150px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .menu {
    position: absolute;
    top: calc(100% + 8px);
    left: 0;
    z-index: 70;
    width: 280px;
    padding: 8px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
    box-shadow: var(--shadow-md);
  }

  .menu__heading {
    padding: 4px 8px 7px;
    color: var(--text-muted);
    font-size: 0.66rem;
    font-weight: 650;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  .menu__list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 260px;
    overflow-y: auto;
  }

  .menu__item {
    display: flex;
    align-items: center;
    gap: 9px;
    width: 100%;
    padding: 7px 8px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-primary);
    text-align: left;
  }

  .menu__item:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .menu__item--active {
    background: var(--bg-accent-soft);
  }

  .menu__avatar {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-subtle);
    font-size: 0.8rem;
    font-weight: 700;
  }

  .menu__text {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .menu__text strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.82rem;
    font-weight: 600;
  }

  .menu__text small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.66rem;
  }

  .menu__check {
    flex: 0 0 auto;
    display: inline-flex;
    color: var(--accent);
  }

  .menu__divider {
    height: 1px;
    margin: 7px 4px;
    background: var(--border-subtle);
  }

  .menu__action {
    display: flex;
    align-items: center;
    gap: 9px;
    width: 100%;
    padding: 8px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-secondary);
    font-size: 0.81rem;
    font-weight: 560;
    text-align: left;
  }

  .menu__action:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  @media (max-width: 880px) {
    .project-switcher {
      padding: 0 8px;
    }

    .project-switcher__label {
      max-width: 110px;
    }
  }
</style>
