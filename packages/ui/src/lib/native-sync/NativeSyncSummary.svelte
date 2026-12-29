<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import type { NativeSyncSummary } from './types.ts';

  interface Props {
    summary: NativeSyncSummary;
  }

  let { summary }: Props = $props();
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);
  const number = (value: number) => formatNumber(value, locale);

  const counters = $derived([
    { key: 'uploaded', label: t.nativeSync.uploaded, value: summary.uploaded },
    { key: 'downloaded', label: t.nativeSync.downloaded, value: summary.downloaded },
    { key: 'deletedLocal', label: t.nativeSync.deletedLocal, value: summary.deletedLocal },
    { key: 'deletedRemote', label: t.nativeSync.deletedRemote, value: summary.deletedRemote },
    { key: 'skipped', label: t.nativeSync.skipped, value: summary.skipped }
  ]);
</script>

<div class="sync-summary">
  <div class="sync-summary__header">
    <div>
      <h3>{summary.dryRun ? t.nativeSync.previewTitle : t.nativeSync.runTitle}</h3>
      {#if summary.dryRun}
        <p>{t.nativeSync.previewHint}</p>
      {/if}
    </div>
    <span class="sync-summary__duration">
      {t.nativeSync.duration}: {t.nativeSync.durationValue(number(summary.durationMs))}
    </span>
  </div>

  <dl class="sync-summary__counts">
    {#each counters as counter (counter.key)}
      <div class="sync-summary__count">
        <dt>{counter.label}</dt>
        <dd>{number(counter.value)}</dd>
      </div>
    {/each}
  </dl>

  {#if summary.conflicts.length > 0}
    <section class="sync-summary__notice sync-summary__notice--warning" aria-labelledby="sync-conflicts-title">
      <h4 id="sync-conflicts-title">
        <Icon name="warning" size={14} />
        {summary.dryRun ? t.nativeSync.previewConflictsTitle : t.nativeSync.runConflictsTitle}
      </h4>
      <p>{t.nativeSync.conflictsHint}</p>
      <ul>
        {#each summary.conflicts as conflict (`${conflict.originalPath}:${conflict.conflictPath}`)}
          <li aria-label={t.nativeSync.conflictPair(conflict.originalPath, conflict.conflictPath)}>
            <code>{conflict.originalPath}</code>
            <span aria-hidden="true">→</span>
            <code>{conflict.conflictPath}</code>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if summary.errors.length > 0}
    <section class="sync-summary__notice sync-summary__notice--danger" aria-labelledby="sync-errors-title">
      <h4 id="sync-errors-title">
        <Icon name="warning" size={14} />
        {t.nativeSync.errorsTitle}
      </h4>
      <p>{t.nativeSync.errorsHint}</p>
      <ul>
        {#each summary.errors as issue, index (`${index}:${issue.path ?? ''}:${issue.code}`)}
          <li>
            {#if issue.path}<code>{issue.path}</code>{/if}
            <span>{issue.message}</span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</div>

<style>
  .sync-summary {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .sync-summary__header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .sync-summary__header h3 {
    margin: 0;
    font-size: 0.86rem;
    font-weight: 640;
  }

  .sync-summary__header p {
    margin: 4px 0 0;
    color: var(--text-secondary);
    font-size: 0.74rem;
  }

  .sync-summary__duration {
    flex: 0 0 auto;
    color: var(--text-muted);
    font-size: 0.7rem;
    white-space: nowrap;
  }

  .sync-summary__counts {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 7px;
    margin: 0;
  }

  .sync-summary__count {
    min-width: 0;
    padding: 8px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
  }

  .sync-summary__count dt {
    color: var(--text-secondary);
    font-size: 0.65rem;
    line-height: 1.3;
  }

  .sync-summary__count dd {
    margin: 3px 0 0;
    font-size: 0.95rem;
    font-weight: 650;
  }

  .sync-summary__notice {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-strong);
    font-size: 0.74rem;
  }

  .sync-summary__notice--warning {
    border-color: color-mix(in srgb, var(--warning) 55%, var(--border-strong));
    background: color-mix(in srgb, var(--warning) 7%, var(--bg-input));
  }

  .sync-summary__notice--danger {
    border-color: color-mix(in srgb, var(--danger) 50%, var(--border-strong));
    background: color-mix(in srgb, var(--danger) 7%, var(--bg-input));
  }

  .sync-summary__notice h4 {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    font-size: 0.78rem;
    font-weight: 640;
  }

  .sync-summary__notice--warning h4 {
    color: var(--warning);
  }

  .sync-summary__notice--danger h4 {
    color: var(--danger);
  }

  .sync-summary__notice p {
    margin: 0;
    color: var(--text-secondary);
    line-height: 1.45;
  }

  .sync-summary__notice ul {
    display: flex;
    flex-direction: column;
    gap: 5px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .sync-summary__notice li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 5px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .sync-summary__notice code {
    padding: 1px 4px;
    border-radius: 4px;
    background: var(--bg-hover);
    color: var(--text-primary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.7rem;
  }

  @media (max-width: 520px) {
    .sync-summary__counts {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .sync-summary__header {
      flex-direction: column;
      gap: 4px;
    }
  }
</style>
