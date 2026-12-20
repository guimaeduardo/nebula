<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import ReturnToCalendarButton from '#lib/components/files/ReturnToCalendarButton.svelte';
  import CalendarView from '../../../modules/calendar/CalendarView.svelte';
  import CanvasLoader from '../../../modules/canvas/CanvasLoader.svelte';
  import GraphLoader from '../../../modules/graph/GraphLoader.svelte';
  import KanbanBoard from '../../../modules/kanban/KanbanBoard.svelte';
  import NoteEditor from '../../../modules/notes/NoteEditor.svelte';
  import Onboarding from '#lib/components/projects/Onboarding.svelte';
  import ProjectPicker from '#lib/components/projects/ProjectPicker.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  const workspace = getWorkspaceController();
  const t = $derived(i18n.catalog);
  const session = workspace.session;

  const project = $derived(workspace.activeProject);
  const selected = $derived(session.selectedFile);

  const counts = $derived.by(() => {
    const files = session.snapshot.files;
    return {
      notes: files.filter((file) => file.kind === 'note').length,
      kanbans: files.filter((file) => file.kind === 'kanban').length,
      boards: files.filter((file) => file.kind === 'board').length
    };
  });

</script>

{#snippet fileHeaderAction()}
  <ReturnToCalendarButton />
{/snippet}

{#if workspace.phase === 'loading'}
  <section class="center-stage center-stage--center" aria-live="polite">
    <div class="stage-status">
      <span class="stage-status__icon"><Icon name="orbit" size={26} /></span>
      <p class="stage-status__title">{t.centerStage.loadingWorkspaceTitle}</p>
      <p class="stage-status__text">{t.centerStage.loadingWorkspaceText}</p>
    </div>
  </section>
{:else if workspace.phase === 'unavailable'}
  <section class="center-stage center-stage--center" aria-labelledby="stage-title">
    <div class="stage-status">
      <span class="stage-status__icon stage-status__icon--error">
        <Icon name="warning" size={24} />
      </span>
      <p class="stage-status__eyebrow">{t.centerStage.unavailableEyebrow}</p>
      <h1 id="stage-title" class="stage-status__title">{t.centerStage.unavailableTitle}</h1>
      <p class="stage-status__text">
        {workspace.operationError ?? t.centerStage.unavailableFallback}
      </p>
      <button type="button" class="stage-button" onclick={() => void workspace.boot()}>
        {t.common.tryAgain}
      </button>
    </div>
  </section>
{:else if workspace.phase === 'onboarding'}
  <section class="center-stage center-stage--scroll">
    <Onboarding />
  </section>
{:else if workspace.phase === 'picker'}
  <section class="center-stage center-stage--scroll">
    <ProjectPicker />
  </section>
{:else if session.status === 'loading'}
  <section class="center-stage center-stage--center" aria-live="polite">
    <div class="stage-status">
      <span class="stage-status__icon"><Icon name="refresh" size={24} /></span>
      <p class="stage-status__title">{t.centerStage.loadingProject(project?.manifest.name ?? t.centerStage.theProject)}</p>
      <p class="stage-status__text">{t.centerStage.indexing}</p>
    </div>
  </section>
{:else if session.status === 'error'}
  <section class="center-stage center-stage--center" aria-labelledby="stage-title">
    <div class="stage-status">
      <span class="stage-status__icon stage-status__icon--error">
        <Icon name="warning" size={24} />
      </span>
      <h1 id="stage-title" class="stage-status__title">{t.centerStage.loadProjectError}</h1>
      <p class="stage-status__text">
        {session.error ?? t.centerStage.loadProjectFallback}
      </p>
      <button type="button" class="stage-button" onclick={() => void session.refresh()}>
        {t.common.tryAgain}
      </button>
    </div>
  </section>
{:else if session.activeView === 'graph'}
  {#key `${project?.slug ?? ''}:graph`}
    <GraphLoader
      slug={project?.slug ?? ''}
      graph={session.snapshot.graph}
      selectedPath={session.selectedPath}
      onOpenFile={(path) => session.selectFile(path)}
      onClose={() => session.closeGraph()}
    />
  {/key}
{:else if session.activeView === 'calendar'}
  {#key `${project?.slug ?? ''}:calendar`}
    <CalendarView />
  {/key}
{:else if selected?.kind === 'note'}
  {#key `${project?.slug ?? ''}:${selected.path}`}
    <NoteEditor headerAction={fileHeaderAction} />
  {/key}
{:else if selected?.kind === 'kanban'}
  {#key `${project?.slug ?? ''}:${selected.path}`}
    <KanbanBoard headerAction={fileHeaderAction} />
  {/key}
{:else if selected?.kind === 'board'}
  {#key `${project?.slug ?? ''}:${selected.path}`}
    <CanvasLoader headerAction={fileHeaderAction} />
  {/key}
{:else if project}
  <section class="center-stage center-stage--center" aria-labelledby="stage-title">
    <div class="stage-empty">
      <div class="stage-empty__orb" aria-hidden="true">
        <span class="stage-empty__ring stage-empty__ring--outer"></span>
        <span class="stage-empty__ring stage-empty__ring--inner"></span>
        <span
          class="stage-empty__mark"
          style:background={project.manifest.color ?? 'var(--bg-elevated)'}
          style:color={project.manifest.color ? 'var(--accent-contrast)' : 'var(--accent)'}
        >
          {#if project.manifest.icon}
            <span class="stage-empty__emoji">{project.manifest.icon}</span>
          {:else}
            <Icon name="orbit" size={32} strokeWidth={1.5} />
          {/if}
        </span>
      </div>

      <p class="stage-empty__eyebrow">{t.centerStage.emptyEyebrow}</p>
      <h1 id="stage-title" class="stage-empty__title">{project.manifest.name}</h1>
      <p class="stage-empty__text">
        {t.centerStage.emptyText}
      </p>

      <div class="project-stats" aria-label={t.centerStage.filesAria}>
        <span><strong>{counts.notes}</strong> {t.centerStage.statNotes}</span>
        <span><strong>{counts.kanbans}</strong> {t.centerStage.statKanbans}</span>
        <span><strong>{counts.boards}</strong> {t.centerStage.statBoards}</span>
        <span><strong>{session.snapshot.tags.length}</strong> {t.centerStage.statTags}</span>
      </div>

      {#if project.manifest.theme}
        <p class="stage-empty__theme">
          {t.centerStage.themeFixedBefore} <strong>{project.manifest.theme}</strong>{t.centerStage.themeFixedAfter}
        </p>
      {/if}
    </div>
  </section>
{/if}

<style>
  .center-stage {
    width: 100%;
    height: 100%;
    min-height: 100%;
  }

  .center-stage--center {
    display: grid;
    place-items: center;
    padding: clamp(28px, 6vw, 72px) clamp(20px, 5vw, 64px);
  }

  .center-stage--scroll {
    display: flex;
    justify-content: center;
    align-items: flex-start;
    overflow-y: auto;
    padding: clamp(24px, 5vw, 64px) clamp(16px, 4vw, 48px);
  }

  .stage-status {
    display: flex;
    flex-direction: column;
    align-items: center;
    max-width: 500px;
    text-align: center;
  }

  .stage-status__icon {
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    margin-bottom: 18px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--border-accent);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  .stage-status__icon--error {
    border-color: var(--border-strong);
    background: color-mix(in srgb, var(--warning) 10%, transparent);
    color: var(--warning);
  }

  .stage-status__eyebrow {
    margin-bottom: 8px;
    color: var(--warning);
    font-size: 0.68rem;
    font-weight: 650;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .stage-status__title {
    font-size: clamp(1.3rem, 2.4vw, 1.7rem);
    font-weight: 680;
    line-height: 1.2;
    letter-spacing: -0.02em;
  }

  .stage-status__text {
    margin-top: 10px;
    color: var(--text-secondary);
    font-size: 0.86rem;
    line-height: 1.6;
    text-wrap: pretty;
  }

  .stage-button {
    margin-top: 20px;
    height: 36px;
    padding: 0 14px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.82rem;
    font-weight: 600;
  }

  .stage-button:hover {
    background: var(--bg-hover);
  }

  .stage-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    max-width: 560px;
    text-align: center;
  }

  .stage-empty__orb {
    position: relative;
    display: grid;
    place-items: center;
    width: 124px;
    height: 124px;
    margin-bottom: 26px;
  }

  .stage-empty__ring {
    position: absolute;
    border-radius: 50%;
    border: 1px solid var(--border-accent);
  }

  .stage-empty__ring--outer {
    inset: 0;
    opacity: 0.65;
  }

  .stage-empty__ring--inner {
    inset: 18px;
    background: var(--bg-accent-soft);
  }

  .stage-empty__mark {
    position: relative;
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--border-accent);
    box-shadow: var(--shadow-md);
  }

  .stage-empty__emoji {
    font-size: 1.9rem;
    line-height: 1;
  }

  .stage-empty__eyebrow {
    margin: 0 0 10px;
    font-size: 0.7rem;
    font-weight: 650;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--accent);
  }

  .stage-empty__title {
    margin: 0;
    font-size: clamp(1.6rem, 2.6vw, 2.2rem);
    font-weight: 680;
    line-height: 1.15;
    letter-spacing: -0.025em;
    color: var(--text-primary);
    text-wrap: balance;
  }

  .stage-empty__text {
    margin: 12px 0 0;
    max-width: 44ch;
    color: var(--text-secondary);
    font-size: 0.92rem;
    line-height: 1.65;
    text-wrap: pretty;
  }

  .project-stats {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    margin-top: 24px;
  }

  .project-stats span {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    padding: 6px 11px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    color: var(--text-muted);
    font-size: 0.73rem;
  }

  .project-stats strong {
    color: var(--text-primary);
    font-size: 0.82rem;
    font-variant-numeric: tabular-nums;
  }

  .stage-empty__theme {
    margin-top: 16px;
    max-width: 48ch;
    color: var(--text-muted);
    font-size: 0.73rem;
    line-height: 1.55;
  }

  .stage-empty__theme strong {
    color: var(--text-secondary);
    font-weight: 600;
  }
</style>
