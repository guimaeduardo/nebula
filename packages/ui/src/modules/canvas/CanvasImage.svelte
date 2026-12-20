<script lang="ts">
  import { i18n } from '#lib/i18n/i18n.svelte.ts';

  interface Props {
    path: string | undefined;
    readAttachment: (path: string) => Promise<Blob>;
  }

  let { path, readAttachment }: Props = $props();
  const t = $derived(i18n.catalog);

  let url = $state<string | null>(null);
  let status = $state<'loading' | 'ready' | 'missing'>('loading');

  $effect(() => {
    const current = path;
    url = null;
    if (current === undefined || current.trim().length === 0) {
      status = 'missing';
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    status = 'loading';

    readAttachment(current)
      .then((blob) => {
        if (cancelled) {
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        url = objectUrl;
        status = 'ready';
      })
      .catch(() => {
        if (!cancelled) {
          status = 'missing';
        }
      });

    return () => {
      cancelled = true;
      if (objectUrl !== null) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  });
</script>

{#if status === 'ready' && url !== null}
  <img class="canvas-image" src={url} alt={path ?? t.canvas.imageView.alt} draggable="false" />
{:else if status === 'loading'}
  <span class="canvas-image__placeholder">{t.canvas.imageView.loading}</span>
{:else}
  <span class="canvas-image__placeholder canvas-image__placeholder--missing">
    {t.canvas.imageView.missing}
    {#if path}
      <code>{path}</code>
    {/if}
  </span>
{/if}

<style>
  .canvas-image {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    pointer-events: none;
    user-select: none;
  }

  .canvas-image__placeholder {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    width: 100%;
    height: 100%;
    padding: 10px;
    color: var(--text-muted);
    font-size: 0.72rem;
    text-align: center;
  }

  .canvas-image__placeholder--missing {
    color: var(--warning);
  }

  .canvas-image__placeholder code {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-mono);
    font-size: 0.65rem;
    color: var(--text-muted);
  }
</style>
