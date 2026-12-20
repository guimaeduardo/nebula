<script lang="ts">
  import { isLocaleId } from '@nebula/shared';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';

  interface Props {
    compact?: boolean;
  }

  let { compact = false }: Props = $props();

  const workspace = getWorkspaceController();
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);

  let busy = $state(false);
  let feedback = $state<'saved' | 'error' | null>(null);

  async function handleChange(event: Event & { currentTarget: HTMLSelectElement }): Promise<void> {
    const next = event.currentTarget.value;
    if (!isLocaleId(next) || busy || next === locale) {
      return;
    }

    busy = true;
    feedback = null;
    const saved = await workspace.changeLocale(next);
    busy = false;
    feedback = saved ? 'saved' : 'error';
  }
</script>

<div class="language" class:language--compact={compact}>
  <label class="language__label" for="nebula-language">{t.language.label}</label>
  <select
    id="nebula-language"
    class="language__select"
    value={locale}
    disabled={busy}
    aria-describedby="nebula-language-hint"
    onchange={handleChange}
  >
    <option value="pt-BR">{t.language.options.ptBR}</option>
    <option value="en">{t.language.options.en}</option>
  </select>
  <p id="nebula-language-hint" class="language__hint">{t.language.description}</p>
  {#if feedback === 'saved'}
    <p class="language__feedback language__feedback--success" role="status">
      {t.language.saved}
    </p>
  {:else if feedback === 'error'}
    <p class="language__feedback language__feedback--error" role="alert">
      {t.language.saveError}
    </p>
  {/if}
</div>

<style>
  .language {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
  }

  .language__label {
    color: var(--text-secondary);
    font-size: 0.78rem;
    font-weight: 620;
  }

  .language__select {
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

  .language__select:focus {
    border-color: var(--accent);
  }

  .language__select:disabled {
    opacity: 0.6;
    cursor: wait;
  }

  .language__hint {
    color: var(--text-muted);
    font-size: 0.72rem;
    line-height: 1.45;
  }

  .language__feedback {
    margin: 0;
    font-size: 0.73rem;
    line-height: 1.45;
  }

  .language__feedback--success {
    color: var(--success);
  }

  .language__feedback--error {
    color: var(--danger);
  }

  .language--compact {
    gap: 5px;
  }

  .language--compact .language__select {
    height: 34px;
    font-size: 0.8rem;
  }
</style>
