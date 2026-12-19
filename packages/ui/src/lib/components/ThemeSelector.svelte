<script lang="ts">
  import type { ThemeId } from '@nebula/shared';
  import { THEME_OPTIONS, themeState } from '#lib/themes/theme.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import Icon from './Icon.svelte';

  const workspace = getWorkspaceController();

  const hasOverride = $derived(
    workspace.activeProject !== null && workspace.activeProject.manifest.theme !== null
  );
  const scopeLabel = $derived(
    hasOverride ? 'Tema do projecto (override)' : 'Tema global do workspace'
  );

  function handleChange(event: Event & { currentTarget: HTMLSelectElement }): void {
    workspace.changeTheme(event.currentTarget.value as ThemeId);
  }
</script>

<label class="theme-selector" title={scopeLabel}>
  <span class="theme-selector__icon" aria-hidden="true"><Icon name="sun" size={16} /></span>
  <span class="sr-only">{scopeLabel}</span>
  <select
    class="theme-selector__select"
    value={themeState.current}
    aria-label={scopeLabel}
    onchange={handleChange}
  >
    {#each THEME_OPTIONS as option (option.id)}
      <option value={option.id}>{option.label}</option>
    {/each}
  </select>
  <span class="theme-selector__chevron" aria-hidden="true">
    <Icon name="chevron-down" size={13} />
  </span>
</label>

<style>
  .theme-selector {
    position: relative;
    display: inline-flex;
    align-items: center;
    flex: 0 0 auto;
    height: 34px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-secondary);
    transition: border-color var(--transition-fast);
  }

  .theme-selector:hover {
    border-color: var(--border-strong);
    background: var(--bg-hover);
  }

  .theme-selector__icon {
    display: inline-flex;
    margin-left: 9px;
    color: var(--accent);
    pointer-events: none;
  }

  .theme-selector__select {
    appearance: none;
    -webkit-appearance: none;
    height: 100%;
    padding: 0 27px 0 7px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-primary);
    font-size: 0.8rem;
    font-weight: 560;
    cursor: pointer;
  }

  .theme-selector__select option {
    background: var(--bg-elevated);
    color: var(--text-primary);
  }

  .theme-selector__select:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .theme-selector__chevron {
    position: absolute;
    top: 50%;
    right: 8px;
    display: inline-flex;
    transform: translateY(-50%);
    color: var(--text-muted);
    pointer-events: none;
  }

  @media (max-width: 480px) {
    .theme-selector__icon {
      display: none;
    }

    .theme-selector__select {
      padding-left: 10px;
    }
  }
</style>
