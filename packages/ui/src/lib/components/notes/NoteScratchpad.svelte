<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  const workspace = getWorkspaceController();
  const session = workspace.session;

  const file = $derived(session.selectedFile);

  const saveLabel = $derived(
    session.saveStatus === 'saving'
      ? 'A guardar…'
      : session.saveStatus === 'saved'
        ? 'Guardado'
        : session.saveStatus === 'error'
          ? 'Não guardado'
          : 'Sem alterações'
  );

  function handleInput(event: Event & { currentTarget: HTMLTextAreaElement }): void {
    session.editNote(event.currentTarget.value);
  }
</script>

{#if file && file.kind === 'note'}
  <div class="scratch">
    <header class="scratch__header">
      <span class="scratch__icon" aria-hidden="true"><Icon name="note" size={17} /></span>
      <div class="scratch__meta">
        <span class="scratch__path">{file.path}</span>
        <span class="scratch__hint">Área de texto temporária — o editor visual chega na Etapa 3.</span>
      </div>
      <span class="save-state save-state--{session.saveStatus}" role="status" aria-live="polite">
        <span class="save-state__dot" aria-hidden="true"></span>
        {saveLabel}
      </span>
    </header>

    {#if session.saveError}
      <div class="scratch__error" role="alert">
        <span>{session.saveError}</span>
        <button type="button" onclick={() => void session.flushPendingSave()}>
          Tentar novamente
        </button>
      </div>
    {/if}

    <textarea
      class="scratch__editor"
      aria-label={`Conteúdo da nota ${file.title}`}
      spellcheck="false"
      value={session.draftContent}
      oninput={handleInput}
      onblur={() => void session.flushPendingSave()}
      placeholder="Escreva em Markdown. Use [[Nome da nota]] para ligar e #tag para classificar."
    ></textarea>

    <footer class="scratch__footer">
      <span>Markdown · gravação automática após uma pausa</span>
      <span class="scratch__footer-path">{file.title}</span>
    </footer>
  </div>
{/if}

<style>
  .scratch {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--bg-app);
  }

  .scratch__header {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px clamp(16px, 3vw, 28px);
    border-bottom: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
  }

  .scratch__icon {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-accent-soft);
    color: var(--accent);
  }

  .scratch__meta {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .scratch__path {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-secondary);
    font-family: var(--font-mono);
    font-size: 0.72rem;
  }

  .scratch__hint {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-muted);
    font-size: 0.7rem;
  }

  .save-state {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 9px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-muted);
    font-size: 0.69rem;
    font-weight: 560;
    white-space: nowrap;
  }

  .save-state__dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--text-muted);
  }

  .save-state--saving {
    color: var(--warning);
  }

  .save-state--saving .save-state__dot {
    background: var(--warning);
  }

  .save-state--saved {
    color: var(--success);
  }

  .save-state--saved .save-state__dot {
    background: var(--success);
  }

  .save-state--error {
    color: var(--danger);
  }

  .save-state--error .save-state__dot {
    background: var(--danger);
  }

  .scratch__error {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px clamp(16px, 3vw, 28px);
    border-bottom: 1px solid var(--danger);
    background: color-mix(in srgb, var(--danger) 10%, var(--bg-app));
    color: var(--danger);
    font-size: 0.76rem;
    line-height: 1.45;
  }

  .scratch__error button {
    flex: 0 0 auto;
    padding: 4px 9px;
    border-radius: var(--radius-xs);
    border: 1px solid currentColor;
    background: transparent;
    color: inherit;
    font-size: 0.72rem;
    font-weight: 600;
  }

  .scratch__editor {
    flex: 1 1 auto;
    width: 100%;
    min-height: 240px;
    padding: clamp(18px, 3vw, 32px) clamp(16px, 4vw, 44px);
    border: 0;
    outline: none;
    resize: none;
    background: transparent;
    color: var(--text-primary);
    font-family: var(--font-mono);
    font-size: 0.9rem;
    line-height: 1.75;
    tab-size: 2;
  }

  .scratch__editor::placeholder {
    color: var(--text-muted);
  }

  .scratch__footer {
    flex: 0 0 auto;
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 8px clamp(16px, 3vw, 28px);
    border-top: 1px solid var(--border-subtle);
    color: var(--text-muted);
    font-size: 0.68rem;
  }

  .scratch__footer-path {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (max-width: 620px) {
    .scratch__hint {
      display: none;
    }

    .scratch__footer-path {
      display: none;
    }
  }
</style>
