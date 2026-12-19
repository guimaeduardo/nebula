<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { getStorageAdapter } from '#lib/storage/index.ts';

  type ConnectionStatus = 'checking' | 'connected' | 'offline';

  const storage = getStorageAdapter();
  let status = $state<ConnectionStatus>('checking');

  const statusLabel = $derived(
    status === 'checking'
      ? 'Verificando servidor local…'
      : status === 'connected'
        ? 'Servidor local conectado'
        : 'Servidor local indisponível'
  );

  onMount(() => {
    let cancelled = false;

    void (async () => {
      try {
        await storage.list('');
        if (!cancelled) {
          status = 'connected';
        }
      } catch {
        if (!cancelled) {
          status = 'offline';
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  });
</script>

<section class="center-stage" aria-labelledby="stage-title">
  <div class="stage-empty">
    <div class="stage-empty__orb" aria-hidden="true">
      <span class="stage-empty__ring stage-empty__ring--outer"></span>
      <span class="stage-empty__ring stage-empty__ring--inner"></span>
      <span class="stage-empty__mark"><Icon name="orbit" size={36} strokeWidth={1.5} /></span>
    </div>

    <p class="stage-empty__eyebrow">Nebula · workspace local</p>
    <h1 id="stage-title" class="stage-empty__title">Nenhum projeto aberto</h1>
    <p class="stage-empty__text">
      Quando um projeto for criado, notas, kanbans, boards e calendário aparecerão nesta área.
    </p>

    <div class="connection connection--{status}" role="status" aria-live="polite">
      <span class="connection__dot" aria-hidden="true"></span>
      <span>{statusLabel}</span>
    </div>
  </div>
</section>

<style>
  .center-stage {
    display: grid;
    place-items: center;
    min-height: 100%;
    padding: clamp(28px, 6vw, 72px) clamp(20px, 5vw, 64px);
  }

  .stage-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    max-width: 520px;
    text-align: center;
  }

  .stage-empty__orb {
    position: relative;
    display: grid;
    place-items: center;
    width: 124px;
    height: 124px;
    margin-bottom: 28px;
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
    background: var(--bg-elevated);
    color: var(--accent);
    box-shadow: var(--shadow-md);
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
    max-width: 42ch;
    color: var(--text-secondary);
    font-size: 0.94rem;
    line-height: 1.65;
    text-wrap: pretty;
  }

  .connection {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin-top: 26px;
    padding: 7px 12px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    color: var(--text-muted);
    box-shadow: var(--shadow-sm);
    font-size: 0.75rem;
    font-weight: 540;
  }

  .connection__dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--text-muted);
  }

  .connection--connected {
    color: var(--text-secondary);
  }

  .connection--connected .connection__dot {
    background: var(--success);
  }

  .connection--checking .connection__dot {
    background: var(--warning);
  }

  .connection--offline {
    color: var(--text-secondary);
  }

  .connection--offline .connection__dot {
    background: var(--danger);
  }
</style>
