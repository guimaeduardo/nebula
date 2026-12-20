<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import {
    PROJECT_NAME_MAX_LENGTH,
    cleanProjectName,
    type ThemeId
  } from '@nebula/shared';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { THEME_OPTIONS } from '#lib/themes/theme.svelte.ts';
  import { getProjectIconChoices } from './projectIcons.ts';

  export interface ProjectFormValues {
    name: string;
    icon: string | null;
    color: string | null;
    theme: ThemeId | null;
    withExample: boolean;
    initialTheme?: ThemeId;
  }

  export interface ProjectFormInitial {
    name: string;
    icon: string | null;
    color: string | null;
    theme: ThemeId | null;
  }

  interface Props {
    submitLabel: string;
    busy: boolean;
    error: string | null;
    showInitialTheme?: boolean;
    initialTheme?: ThemeId;
    showExample?: boolean;
    showThemeOverride?: boolean;
    initial?: ProjectFormInitial;
    onSubmit: (values: ProjectFormValues) => void | Promise<void>;
    onCancel?: () => void;
  }

  let {
    submitLabel,
    busy,
    error,
    showInitialTheme = false,
    initialTheme = 'dark',
    showExample = true,
    showThemeOverride = true,
    initial,
    onSubmit,
    onCancel
  }: Props = $props();

  const t = $derived(i18n.catalog);

  const COLORS: ReadonlyArray<{
    value: string | null;
    labelKey: 'none' | 'violet' | 'blue' | 'green' | 'yellow' | 'coral' | 'red';
  }> = [
    { value: null, labelKey: 'none' },
    { value: '#9285ff', labelKey: 'violet' },
    { value: '#58a6ff', labelKey: 'blue' },
    { value: '#5cd68d', labelKey: 'green' },
    { value: '#f2c14e', labelKey: 'yellow' },
    { value: '#ff8f73', labelKey: 'coral' },
    { value: '#f47c7c', labelKey: 'red' }
  ];

  let name = $state(untrack(() => initial?.name ?? ''));
  let icon = $state(untrack(() => initial?.icon ?? ''));
  let color = $state<string | null>(untrack(() => initial?.color ?? null));
  let themeMode = $state<'inherit' | ThemeId>(untrack(() => initial?.theme ?? 'inherit'));
  let onboardingTheme = $state<ThemeId>(untrack(() => initialTheme));
  let withExample = $state(false);
  let localError = $state<string | null>(null);
  let nameInput: HTMLInputElement | null = $state(null);

  const displayError = $derived(localError ?? error);
  const iconChoices = $derived(getProjectIconChoices(initial?.icon));

  onMount(() => {
    nameInput?.focus();
  });

  async function handleSubmit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (busy) {
      return;
    }

    const cleanName = cleanProjectName(name);
    if (cleanName === null) {
      localError = t.projectForm.nameTooLong(PROJECT_NAME_MAX_LENGTH);
      return;
    }

    localError = null;
    try {
      await onSubmit({
        name: cleanName,
        icon: icon.length > 0 ? icon : null,
        color,
        theme: showThemeOverride ? (themeMode === 'inherit' ? null : themeMode) : null,
        withExample,
        ...(showInitialTheme ? { initialTheme: onboardingTheme } : {})
      });
    } catch (submitError) {
      localError =
        submitError instanceof Error && submitError.message.length > 0
          ? submitError.message
          : t.projectForm.fallbackError;
    }
  }
</script>

<form class="project-form" onsubmit={handleSubmit}>
  <div class="field">
    <label class="field__label" for="project-name">{t.sector.name}</label>
    <input
      id="project-name"
      class="text-input"
      type="text"
      maxlength={PROJECT_NAME_MAX_LENGTH}
      placeholder={t.projectForm.namePlaceholder}
      autocomplete="off"
      bind:this={nameInput}
      value={name}
      oninput={(event) => {
        name = event.currentTarget.value;
        localError = null;
      }}
    />
    <p class="field__hint">{t.projectForm.folderHint}</p>
  </div>

  <div class="field-grid">
    <fieldset class="field fieldset">
      <legend class="field__label">{t.projectForm.icon} <span class="field__optional">{t.common.optional}</span></legend>
      <div class="icon-options" role="group" aria-label={t.sector.iconLabel}>
        {#each iconChoices as option (option.value)}
          <button
            type="button"
            class="icon-option"
            class:icon-option--selected={icon === option.value}
            aria-label={option.value === ''
              ? t.projectForm.noIcon
              : option.isLegacy
                ? `${t.sector.savedIcon} ${option.value}`
                : t.projectForm.iconOption(option.value)}
            title={option.isLegacy ? t.sector.savedIcon : undefined}
            aria-pressed={icon === option.value}
            onclick={() => (icon = option.value)}
          >
            {#if option.value === ''}
              <span class="icon-option__none">—</span>
            {:else}
              <span aria-hidden="true">{option.value}</span>
            {/if}
          </button>
        {/each}
      </div>
    </fieldset>

    <fieldset class="field fieldset">
      <legend class="field__label">{t.projectForm.color} <span class="field__optional">{t.common.optional}</span></legend>
      <div class="color-options" role="group" aria-label={t.sector.colorLabel}>
        {#each COLORS as option (option.labelKey)}
          <button
            type="button"
            class="color-option"
            class:color-option--selected={color === option.value}
            style:--swatch={option.value ?? 'transparent'}
            aria-label={t.projectForm.colors[option.labelKey]}
            title={t.projectForm.colors[option.labelKey]}
            aria-pressed={color === option.value}
            onclick={() => (color = option.value)}
          >
            {#if option.value === null}
              <span class="color-option__none">—</span>
            {/if}
          </button>
        {/each}
      </div>
    </fieldset>
  </div>

  {#if showInitialTheme}
    <div class="field">
      <label class="field__label" for="project-initial-theme">{t.sector.initialTheme}</label>
      <select
        id="project-initial-theme"
        class="select-input"
        value={onboardingTheme}
        onchange={(event) => {
          onboardingTheme = event.currentTarget.value as ThemeId;
        }}
      >
        {#each THEME_OPTIONS as option (option.id)}
          <option value={option.id}>{t.themes[option.id]}</option>
        {/each}
      </select>
    </div>
  {/if}

  {#if showThemeOverride}
    <div class="field">
      <label class="field__label" for="project-theme">{t.sector.theme}</label>
      <select
        id="project-theme"
        class="select-input"
        value={themeMode}
        onchange={(event) => {
          themeMode = event.currentTarget.value as 'inherit' | ThemeId;
        }}
      >
        <option value="inherit">{t.projectForm.useGlobalTheme}</option>
        {#each THEME_OPTIONS as option (option.id)}
          <option value={option.id}>{t.projectForm.fixedTheme(t.themes[option.id])}</option>
        {/each}
      </select>
      <p class="field__hint">{t.sector.themeHint}</p>
    </div>
  {/if}

  {#if showExample}
    <label class="checkbox-field">
      <input type="checkbox" bind:checked={withExample} />
      <span>
        <strong>{t.projectForm.exampleTitle}</strong>
        <small>{t.projectForm.exampleHint}</small>
      </span>
    </label>
  {/if}

  {#if displayError}
    <p class="form-error" role="alert">{displayError}</p>
  {/if}

  <div class="form-actions">
    {#if onCancel}
      <button type="button" class="button button--ghost" disabled={busy} onclick={onCancel}>
        {t.common.cancel}
      </button>
    {/if}
    <button type="submit" class="button button--primary" disabled={busy}>
      {busy ? t.common.creating : submitLabel}
    </button>
  </div>
</form>

<style>
  .project-form {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
  }

  .fieldset {
    margin: 0;
    padding: 0;
    border: 0;
  }

  .field__label {
    padding: 0;
    font-size: 0.78rem;
    font-weight: 620;
    color: var(--text-secondary);
  }

  .field__optional {
    margin-left: 4px;
    font-weight: 500;
    color: var(--text-muted);
  }

  .field__hint {
    color: var(--text-muted);
    font-size: 0.72rem;
    line-height: 1.45;
  }

  .field-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    gap: 18px;
  }

  .text-input,
  .select-input {
    width: 100%;
    height: 38px;
    padding: 0 11px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 0.86rem;
    outline: none;
    transition: border-color var(--transition-fast);
  }

  .text-input:focus,
  .select-input:focus {
    border-color: var(--accent);
  }

  .icon-options {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .icon-option,
  .color-option {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 1rem;
    transition:
      border-color var(--transition-fast),
      background var(--transition-fast);
  }

  .icon-option:hover,
  .color-option:hover {
    border-color: var(--border-strong);
    background: var(--bg-hover);
  }

  .icon-option--selected,
  .color-option--selected {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px var(--bg-accent-soft);
  }

  .icon-option__none,
  .color-option__none {
    color: var(--text-muted);
    font-size: 0.75rem;
  }

  .color-options {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
  }

  .color-option {
    position: relative;
    border-radius: 50%;
    background: var(--bg-input);
    overflow: hidden;
  }

  .color-option::before {
    content: '';
    position: absolute;
    inset: 5px;
    border-radius: 50%;
    background: var(--swatch);
    border: 1px solid var(--border-strong);
  }

  .color-option__none {
    position: relative;
    z-index: 1;
  }

  .checkbox-field {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 12px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    cursor: pointer;
  }

  .checkbox-field input {
    margin-top: 3px;
    accent-color: var(--accent);
  }

  .checkbox-field strong {
    display: block;
    font-size: 0.82rem;
    font-weight: 620;
    color: var(--text-primary);
  }

  .checkbox-field small {
    display: block;
    margin-top: 2px;
    color: var(--text-muted);
    font-size: 0.74rem;
    line-height: 1.45;
  }

  .form-error {
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--danger);
    background: color-mix(in srgb, var(--danger) 10%, transparent);
    color: var(--danger);
    font-size: 0.78rem;
    line-height: 1.45;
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

  @media (max-width: 520px) {
    .field-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
