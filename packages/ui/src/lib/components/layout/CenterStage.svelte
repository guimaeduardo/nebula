<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import KanbanBoard from '../../../modules/kanban/KanbanBoard.svelte';
  import NoteEditor from '../../../modules/notes/NoteEditor.svelte';
  import Onboarding from '#lib/components/projects/Onboarding.svelte';
  import ProjectPicker from '#lib/components/projects/ProjectPicker.svelte';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  const workspace = getWorkspaceController();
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

  const selectedKindLabel = $derived(selected?.kind === 'board' ? 'Board' : 'Kanban');
  const selectedKindStage = 'Etapa 6';
</script>

{#if workspace.phase === 'loading'}
  <section class="center-stage center-stage--center" aria-live="polite">
    <div class="stage-status">
      <span class="stage-status__icon"><Icon name="orbit" size={26} /></span>
      <p class="stage-status__title">A preparar o workspace…</p>
      <p class="stage-status__text">A ler definições e projectos através do servidor local.</p>
    </div>
  </section>
{:else if workspace.phase === 'unavailable'}
  <section class="center-stage center-stage--center" aria-labelledby="stage-title">
    <div class="stage-status">
      <span class="stage-status__icon stage-status__icon--error">
        <Icon name="warning" size={24} />
      </span>
      <p class="stage-status__eyebrow">Servidor local indisponível</p>
      <h1 id="stage-title" class="stage-status__title">Não foi possível abrir o workspace</h1>
      <p class="stage-status__text">
        {workspace.operationError ??
          'Confirme se o servidor do Nebula está em execução e tente novamente.'}
      </p>
      <button type="button" class="stage-button" onclick={() => void workspace.boot()}>
        Tentar novamente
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
      <p class="stage-status__title">A carregar {project?.manifest.name ?? 'o projecto'}…</p>
      <p class="stage-status__text">A indexar notas, kanbans, boards, links e tags.</p>
    </div>
  </section>
{:else if session.status === 'error'}
  <section class="center-stage center-stage--center" aria-labelledby="stage-title">
    <div class="stage-status">
      <span class="stage-status__icon stage-status__icon--error">
        <Icon name="warning" size={24} />
      </span>
      <h1 id="stage-title" class="stage-status__title">Erro ao carregar o projecto</h1>
      <p class="stage-status__text">
        {session.error ?? 'Não foi possível ler os ficheiros deste projecto.'}
      </p>
      <button type="button" class="stage-button" onclick={() => void session.refresh()}>
        Tentar novamente
      </button>
    </div>
  </section>
{:else if selected?.kind === 'note'}
  {#key `${project?.slug ?? ''}:${selected.path}`}
    <NoteEditor />
  {/key}
{:else if selected?.kind === 'kanban'}
  {#key `${project?.slug ?? ''}:${selected.path}`}
    <KanbanBoard />
  {/key}
{:else if selected}
  <section class="center-stage center-stage--center" aria-labelledby="stage-title">
    <div class="artifact">
      <span class="artifact__icon artifact__icon--{selected.kind}" aria-hidden="true">
        <Icon name="board" size={28} />
      </span>
      <p class="stage-status__eyebrow">{selectedKindLabel}</p>
      <h1 id="stage-title" class="artifact__title">{selected.title}</h1>
      <code class="artifact__path">{selected.path}</code>
      <p class="artifact__text">
        O ficheiro já existe em disco e está indexado. O editor visual deste módulo chega na
        {selectedKindStage}; para já pode consultar links, backlinks e tags no inspector.
      </p>
      {#if selected.issue}
        <p class="artifact__warning" role="alert">
          <Icon name="warning" size={15} />
          {selected.issue.message}
        </p>
      {/if}
    </div>
  </section>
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

      <p class="stage-empty__eyebrow">Universo activo</p>
      <h1 id="stage-title" class="stage-empty__title">{project.manifest.name}</h1>
      <p class="stage-empty__text">
        Seleccione uma nota, kanban ou board na barra esquerda, ou crie um novo ficheiro para
        começar.
      </p>

      <div class="project-stats" aria-label="Ficheiros do projecto">
        <span><strong>{counts.notes}</strong> notas</span>
        <span><strong>{counts.kanbans}</strong> kanbans</span>
        <span><strong>{counts.boards}</strong> boards</span>
        <span><strong>{session.snapshot.tags.length}</strong> tags</span>
      </div>

      {#if project.manifest.theme}
        <p class="stage-empty__theme">
          Este universo usa o tema fixo <strong>{project.manifest.theme}</strong>; o tema global
          continua disponível nas definições do projecto.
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

  .artifact {
    display: flex;
    flex-direction: column;
    align-items: center;
    max-width: 560px;
    text-align: center;
  }

  .artifact__icon {
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    margin-bottom: 18px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    box-shadow: var(--shadow-sm);
  }

  .artifact__icon--kanban {
    color: var(--pomodoro);
  }

  .artifact__icon--board {
    color: var(--success);
  }

  .artifact__title {
    font-size: clamp(1.5rem, 2.6vw, 2rem);
    font-weight: 680;
    line-height: 1.2;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
  }

  .artifact__path {
    margin-top: 8px;
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.73rem;
    overflow-wrap: anywhere;
  }

  .artifact__text {
    margin-top: 14px;
    color: var(--text-secondary);
    font-size: 0.88rem;
    line-height: 1.65;
    text-wrap: pretty;
  }

  .artifact__warning {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    margin-top: 16px;
    padding: 8px 11px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--warning);
    background: color-mix(in srgb, var(--warning) 9%, transparent);
    color: var(--warning);
    font-size: 0.75rem;
  }
</style>
