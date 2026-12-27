<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import LanguageSelector from '#lib/components/common/LanguageSelector.svelte';
  import NebulaLogo from '#lib/components/NebulaLogo.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import ProjectForm, { type ProjectFormValues } from './ProjectForm.svelte';

  const workspace = getWorkspaceController();
  const t = $derived(i18n.catalog);

  async function handleSubmit(values: ProjectFormValues): Promise<void> {
    await workspace.createProject(
      {
        name: values.name,
        icon: values.icon,
        color: values.color,
        theme: null,
        withExample: values.withExample
      },
      { ...(values.initialTheme ? { globalTheme: values.initialTheme } : {}) }
    );
  }
</script>

<section class="onboarding" aria-labelledby="onboarding-title">
  <div class="onboarding__intro">
    <div class="onboarding__brand">
      <NebulaLogo variant="vertical" />
    </div>
    <span class="onboarding__eyebrow">{t.onboarding.eyebrow}</span>
    <h1 id="onboarding-title" class="onboarding__title">{t.sector.onboardingTitle}</h1>
    <p class="onboarding__text">
      {t.onboarding.introLead}
      <code>.md</code> {t.onboarding.introConnector} <code>.json</code> {t.onboarding.introTail}
    </p>
  </div>

  <div class="server-card">
    <span class="server-card__dot" aria-hidden="true"></span>
    <div class="server-card__text">
      <strong>{t.onboarding.serverConnected}</strong>
      {#if workspace.workspaceLabel}
        <code>{workspace.workspaceLabel}</code>
      {:else}
        <span>{t.onboarding.serverRootFallback}</span>
      {/if}
    </div>
  </div>

  {#if workspace.warnings.length > 0}
    <div class="warning-box" role="status">
      <Icon name="warning" size={16} />
      <ul>
        {#each workspace.warnings as warning (warning)}
          <li>{warning}</li>
        {/each}
      </ul>
    </div>
  {/if}

  <div class="onboarding__language">
    <LanguageSelector compact />
  </div>

  <div class="onboarding__card">
    <ProjectForm
      submitLabel={t.sector.createSubmit}
      busy={workspace.busy}
      error={workspace.operationError}
      showInitialTheme
      initialTheme={workspace.settings.theme}
      showExample
      showThemeOverride={false}
      onSubmit={handleSubmit}
    />
  </div>

  <p class="onboarding__footnote">
    {t.onboarding.footnoteLead} <code>NEBULA_WORKSPACE</code>.
  </p>
</section>

<style>
  .onboarding {
    width: min(100%, 660px);
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .onboarding__intro {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .onboarding__brand {
    align-self: center;
    display: flex;
    justify-content: center;
    max-width: 100%;
  }

  .onboarding__eyebrow {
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

  .onboarding__title {
    font-size: clamp(1.6rem, 3vw, 2.15rem);
    font-weight: 690;
    line-height: 1.15;
    letter-spacing: -0.025em;
  }

  .onboarding__text {
    max-width: 58ch;
    color: var(--text-secondary);
    font-size: 0.92rem;
    line-height: 1.65;
  }

  code {
    font-family: var(--font-mono);
    font-size: 0.85em;
    color: var(--text-secondary);
  }

  .server-card {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
  }

  .server-card__dot {
    flex: 0 0 auto;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--success);
  }

  .server-card__text {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 10px;
    min-width: 0;
    color: var(--text-muted);
    font-size: 0.76rem;
  }

  .server-card__text strong {
    color: var(--text-secondary);
    font-weight: 600;
  }

  .server-card__text code {
    overflow-wrap: anywhere;
  }

  .warning-box {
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

  .warning-box ul {
    margin: 0;
    padding-left: 16px;
  }

  .onboarding__language {
    padding: 14px 16px;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
  }

  .onboarding__card {
    padding: 20px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    box-shadow: var(--shadow-md);
  }

  .onboarding__footnote {
    color: var(--text-muted);
    font-size: 0.72rem;
    line-height: 1.5;
  }

  @media (max-width: 560px) {
    .onboarding__card {
      padding: 16px;
    }
  }
</style>
