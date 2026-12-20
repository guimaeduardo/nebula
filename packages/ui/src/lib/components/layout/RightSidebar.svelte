<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import InspectorPanel from '#lib/components/inspector/InspectorPanel.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  interface Props {
    onCollapse: () => void;
  }

  let { onCollapse }: Props = $props();
  const t = $derived(i18n.catalog);

  const workspace = getWorkspaceController();
  const session = workspace.session;
  const selected = $derived(session.selectedFile);
</script>

<aside id="right-sidebar" class="inspector" aria-label={t.probe.ariaLabel}>
  <div class="inspector__header">
    <div class="inspector__title">
      <span class="inspector__title-icon"><Icon name="sliders" size={16} /></span>
      <span>{t.probe.title}</span>
    </div>
    <button
      type="button"
      class="icon-button icon-button--small"
      onclick={onCollapse}
      aria-label={t.rightSidebar.collapse}
      title={t.rightSidebar.collapse}
    >
      <Icon name="panel-right-close" size={16} />
    </button>
  </div>

  <div class="inspector__body">
    {#if selected}
      <InspectorPanel />
    {:else}
      <div class="inspector__empty">
        <span class="inspector__empty-icon"><Icon name="sliders" size={20} /></span>
        <p class="inspector__empty-title">{t.rightSidebar.emptyTitle}</p>
        <p class="inspector__empty-text">
          {t.rightSidebar.emptyText}
        </p>
      </div>

      <ul class="inspector__hints" aria-label={t.rightSidebar.hintsAria}>
        <li>
          <span class="inspector__hint-icon"><Icon name="link" size={15} /></span>
          <span>{t.rightSidebar.hintLinks}</span>
        </li>
        <li>
          <span class="inspector__hint-icon"><Icon name="hash" size={15} /></span>
          <span>{t.rightSidebar.hintTags}</span>
        </li>
        <li>
          <span class="inspector__hint-icon"><Icon name="sliders" size={15} /></span>
          <span>{t.rightSidebar.hintProps}</span>
        </li>
      </ul>
    {/if}
  </div>
</aside>

<style>
  .inspector {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
    border-left: 1px solid var(--border-subtle);
    background: var(--bg-sidebar);
    color: var(--text-primary);
  }

  .inspector__header {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 46px;
    padding: 8px 12px 8px 16px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .inspector__title {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 0.77rem;
    font-weight: 650;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-secondary);
  }

  .inspector__title-icon {
    display: inline-flex;
    color: var(--accent);
  }

  .inspector__body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding: 18px 16px 22px;
  }

  .inspector__empty {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    padding: 16px;
    border-radius: var(--radius-md);
    border: 1px dashed var(--border-strong);
  }

  .inspector__empty-icon {
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    margin-bottom: 6px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-muted);
  }

  .inspector__empty-title {
    margin: 0;
    font-size: 0.86rem;
    font-weight: 620;
    color: var(--text-primary);
  }

  .inspector__empty-text {
    margin: 0;
    font-size: 0.78rem;
    line-height: 1.55;
    color: var(--text-muted);
  }

  .inspector__hints {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding: 16px 0 0;
    border-top: 1px solid var(--border-subtle);
    list-style: none;
  }

  .inspector__hints li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 10px;
    border-radius: var(--radius-sm);
    color: var(--text-muted);
    font-size: 0.78rem;
  }

  .inspector__hint-icon {
    display: inline-flex;
    color: var(--text-muted);
    opacity: 0.8;
  }
</style>
