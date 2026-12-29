<script lang="ts">
  import { onMount } from 'svelte';
  import Modal from '#lib/components/common/Modal.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { isTauriRuntime } from '#lib/storage/DesktopAdapter.ts';
  import { formatNumber } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getWorkspaceController } from '#lib/workspace/context.ts';
  import { nativeSyncCommands } from './commands.ts';
  import {
    emptyNativeSyncConfig,
    isNativeSyncConfigured,
    loadNativeSyncConfig,
    saveNativeSyncConfig
  } from './config.ts';
  import { classifyNativeSyncError, sanitizeNativeSyncError } from './errors.ts';
  import NativeSyncSummary from './NativeSyncSummary.svelte';
  import type {
    NativeSyncConfig,
    NativeSyncConnectionInfo,
    NativeSyncSummary as SyncSummary
  } from './types.ts';

  interface Props {
    onClose: () => void;
  }

  let { onClose }: Props = $props();

  const workspace = getWorkspaceController();
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);

  let desktopAvailable = $state(false);
  let workspacePath = $state<string | null>(null);
  let loadingConfig = $state(true);
  let serverUrl = $state('');
  let token = $state('');
  let showToken = $state(false);
  let savedConfig = $state<NativeSyncConfig>(emptyNativeSyncConfig());
  let configFeedback = $state<'saved' | null>(null);
  let configError = $state<string | null>(null);
  let actionError = $state<string | null>(null);
  let busyAction = $state<'test' | 'preview' | 'run' | null>(null);
  let connection = $state<NativeSyncConnectionInfo | null>(null);
  let summary = $state<SyncSummary | null>(null);

  const busy = $derived(busyAction !== null);
  const configured = $derived(isNativeSyncConfigured(savedConfig));
  const dirty = $derived(
    serverUrl.trim() !== savedConfig.serverUrl || token.trim() !== savedConfig.token
  );
  const fieldsEmpty = $derived(serverUrl.trim() === '' && token.trim() === '');
  const fieldsComplete = $derived(serverUrl.trim() !== '' && token.trim() !== '');
  const canSave = $derived(
    desktopAvailable &&
      workspacePath !== null &&
      !loadingConfig &&
      !busy &&
      dirty &&
      (fieldsEmpty || fieldsComplete)
  );
  const canAct = $derived(
    desktopAvailable &&
      workspacePath !== null &&
      configured &&
      !dirty &&
      !busy
  );

  function describeError(error: unknown, secret: string): string {
    const raw = sanitizeNativeSyncError(error, secret, t.nativeSync.errorGeneric);
    switch (classifyNativeSyncError(raw)) {
      case 'unauthorized':
        return t.nativeSync.errorUnauthorized;
      case 'unavailable':
        return t.nativeSync.errorUnavailable;
      case 'locked':
        return t.nativeSync.errorLocked;
      case 'state':
        return t.nativeSync.errorState;
      case 'network':
        return t.nativeSync.errorNetwork;
      case 'config':
        return t.nativeSync.errorConfig;
      default:
        return raw;
    }
  }

  onMount(() => {
    let disposed = false;
    void (async () => {
      if (!isTauriRuntime()) {
        loadingConfig = false;
        return;
      }
      desktopAvailable = true;
      try {
        const path = await nativeSyncCommands.workspacePath();
        if (disposed) {
          return;
        }
        workspacePath = path;
        const loaded = loadNativeSyncConfig(window.localStorage, path);
        savedConfig = loaded;
        serverUrl = loaded.serverUrl;
        token = loaded.token;
      } catch (error) {
        if (!disposed) {
          configError = describeError(error, '');
        }
      } finally {
        if (!disposed) {
          loadingConfig = false;
        }
      }
    })();
    return () => {
      disposed = true;
    };
  });

  function close(): void {
    if (!busy) {
      onClose();
    }
  }

  function saveConfig(event: SubmitEvent): void {
    event.preventDefault();
    if (!canSave || workspacePath === null) {
      return;
    }
    const next = fieldsEmpty
      ? emptyNativeSyncConfig()
      : { serverUrl: serverUrl.trim(), token: token.trim() };
    if (!saveNativeSyncConfig(window.localStorage, workspacePath, next)) {
      configError = t.nativeSync.saveError;
      return;
    }
    savedConfig = next;
    serverUrl = next.serverUrl;
    token = next.token;
    configError = null;
    configFeedback = 'saved';
    actionError = null;
    connection = null;
    summary = null;
  }

  async function testConnection(): Promise<void> {
    if (!canAct || workspacePath === null) {
      return;
    }
    busyAction = 'test';
    actionError = null;
    connection = null;
    try {
      connection = await nativeSyncCommands.testConnection(workspacePath, savedConfig);
    } catch (error) {
      actionError = describeError(error, savedConfig.token);
    } finally {
      busyAction = null;
    }
  }

  async function previewSync(): Promise<void> {
    if (!canAct || workspacePath === null) {
      return;
    }
    busyAction = 'preview';
    actionError = null;
    summary = null;
    try {
      summary = await nativeSyncCommands.preview(workspacePath, savedConfig);
    } catch (error) {
      actionError = describeError(error, savedConfig.token);
    } finally {
      busyAction = null;
    }
  }

  async function runSync(): Promise<void> {
    if (!canAct || workspacePath === null) {
      return;
    }
    busyAction = 'run';
    actionError = null;
    summary = null;
    try {
      const path = workspacePath;
      const config = savedConfig;
      summary = await workspace.runNativeSync(() =>
        nativeSyncCommands.run(path, config)
      );
    } catch (error) {
      actionError = describeError(error, savedConfig.token);
    } finally {
      busyAction = null;
    }
  }
</script>

<Modal title={t.nativeSync.title} onClose={close}>
  <div class="native-sync">
    <p class="native-sync__intro">{t.nativeSync.intro}</p>

    {#if loadingConfig}
      <p class="native-sync__message" role="status">{t.nativeSync.loading}</p>
    {:else if !desktopAvailable}
      <p class="native-sync__notice" role="status">
        <Icon name="warning" size={15} />
        <span>{t.nativeSync.desktopOnly}</span>
      </p>
    {:else}
      <form class="native-sync__section" onsubmit={saveConfig}>
        <div class="native-sync__copy">
          <h3>
            <Icon name="refresh" size={15} />
            {t.nativeSync.configTitle}
          </h3>
        </div>

        <label class="native-sync__field">
          <span>{t.nativeSync.serverUrlLabel}</span>
          <input
            type="url"
            inputmode="url"
            autocomplete="off"
            spellcheck="false"
            placeholder={t.nativeSync.serverUrlPlaceholder}
            bind:value={serverUrl}
            disabled={busy}
          />
        </label>
        <p class="native-sync__hint">{t.nativeSync.serverUrlHint}</p>

        <label class="native-sync__field">
          <span>{t.nativeSync.tokenLabel}</span>
          <div class="native-sync__token-row">
            <input
              type={showToken ? 'text' : 'password'}
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              placeholder={t.nativeSync.tokenPlaceholder}
              bind:value={token}
              disabled={busy}
            />
            <button
              type="button"
              class="native-sync__button native-sync__button--compact"
              aria-pressed={showToken}
              disabled={busy}
              onclick={() => (showToken = !showToken)}
            >
              {showToken ? t.nativeSync.hideToken : t.nativeSync.showToken}
            </button>
          </div>
        </label>
        <p class="native-sync__hint">{t.nativeSync.tokenHint}</p>

        <div class="native-sync__save-row">
          <button
            type="submit"
            class="native-sync__button native-sync__button--primary"
            disabled={!canSave}
          >
            {t.nativeSync.save}
          </button>
          {#if dirty && !fieldsEmpty && !fieldsComplete}
            <span class="native-sync__inline-error" role="alert">{t.nativeSync.incomplete}</span>
          {:else if dirty}
            <span class="native-sync__unsaved">{t.nativeSync.unsaved}</span>
          {:else if configFeedback === 'saved' && configured}
            <span class="native-sync__saved" role="status">{t.nativeSync.saved}</span>
          {/if}
        </div>

        {#if configError}
          <p class="native-sync__error" role="alert">{configError}</p>
        {/if}
      </form>

      <section class="native-sync__section" aria-labelledby="native-sync-actions-title">
        <div class="native-sync__copy">
          <h3 id="native-sync-actions-title">{t.nativeSync.actionsTitle}</h3>
          <p>{t.nativeSync.actionsHint}</p>
        </div>

        <div class="native-sync__actions">
          <button
            type="button"
            class="native-sync__button"
            disabled={!canAct}
            aria-busy={busyAction === 'test'}
            onclick={() => void testConnection()}
          >
            {busyAction === 'test' ? t.nativeSync.testing : t.nativeSync.test}
          </button>
          <button
            type="button"
            class="native-sync__button"
            disabled={!canAct}
            aria-busy={busyAction === 'preview'}
            onclick={() => void previewSync()}
          >
            {busyAction === 'preview' ? t.nativeSync.previewing : t.nativeSync.preview}
          </button>
          <button
            type="button"
            class="native-sync__button native-sync__button--primary"
            disabled={!canAct}
            aria-busy={busyAction === 'run'}
            onclick={() => void runSync()}
          >
            {busyAction === 'run' ? t.nativeSync.running : t.nativeSync.run}
          </button>
        </div>

        {#if !configured}
          <p class="native-sync__hint">{t.nativeSync.disabled}</p>
        {:else if dirty}
          <p class="native-sync__hint">{t.nativeSync.saveFirst}</p>
        {/if}
      </section>

      {#if actionError}
        <p class="native-sync__error native-sync__error--block" role="alert">{actionError}</p>
      {/if}

      {#if connection}
        <section class="native-sync__result" aria-live="polite">
          <h3>
            <Icon name="check" size={15} />
            {t.nativeSync.connectionTitle}
          </h3>
          <p>
            {t.nativeSync.connectionSummary(
              connection.manifestVersion,
              formatNumber(connection.files, locale),
              formatNumber(connection.tombstones, locale),
              formatNumber(connection.latencyMs, locale)
            )}
          </p>
        </section>
      {/if}

      {#if summary}
        <section class="native-sync__result native-sync__result--summary" aria-live="polite">
          <NativeSyncSummary {summary} />
        </section>
      {/if}
    {/if}
  </div>
</Modal>

<style>
  .native-sync {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .native-sync__intro,
  .native-sync__message,
  .native-sync__hint {
    margin: 0;
    color: var(--text-secondary);
    font-size: 0.76rem;
    line-height: 1.5;
  }

  .native-sync__section {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 9px;
    padding: 14px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
  }

  .native-sync__copy {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .native-sync__copy h3,
  .native-sync__result h3 {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    font-size: 0.82rem;
    font-weight: 640;
  }

  .native-sync__copy h3 :global(svg),
  .native-sync__result h3 :global(svg) {
    color: var(--accent);
  }

  .native-sync__copy p,
  .native-sync__result p {
    margin: 0;
    color: var(--text-secondary);
    font-size: 0.74rem;
    line-height: 1.45;
  }

  .native-sync__field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    font-size: 0.73rem;
    font-weight: 560;
    color: var(--text-secondary);
  }

  .native-sync__field input {
    width: 100%;
    min-width: 0;
    height: 34px;
    padding: 0 10px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
    color: var(--text-primary);
    font: inherit;
    font-weight: 450;
  }

  .native-sync__field input:focus-visible,
  .native-sync__button:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  .native-sync__field input:disabled {
    opacity: 0.65;
  }

  .native-sync__token-row {
    display: flex;
    gap: 6px;
  }

  .native-sync__save-row,
  .native-sync__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 7px;
    padding-top: 2px;
  }

  .native-sync__button {
    min-height: 32px;
    padding: 0 12px;
    border-radius: var(--radius-xs);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.75rem;
    font-weight: 570;
    cursor: pointer;
  }

  .native-sync__button:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .native-sync__button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .native-sync__button--primary {
    border-color: color-mix(in srgb, var(--accent) 55%, var(--border-strong));
    background: var(--accent);
    color: var(--accent-contrast, #fff);
  }

  .native-sync__button--primary:hover:not(:disabled) {
    background: color-mix(in srgb, var(--accent) 86%, #000);
  }

  .native-sync__button--compact {
    flex: 0 0 auto;
    min-height: 34px;
    padding: 0 9px;
    white-space: nowrap;
  }

  .native-sync__unsaved,
  .native-sync__saved,
  .native-sync__inline-error {
    font-size: 0.72rem;
    line-height: 1.4;
  }

  .native-sync__unsaved {
    color: var(--warning);
  }

  .native-sync__saved {
    color: var(--success);
  }

  .native-sync__inline-error,
  .native-sync__error {
    color: var(--danger);
  }

  .native-sync__error {
    margin: 0;
    font-size: 0.74rem;
    line-height: 1.45;
  }

  .native-sync__error--block {
    padding: 10px;
    border-radius: var(--radius-xs);
    border: 1px solid color-mix(in srgb, var(--danger) 50%, var(--border-strong));
    background: color-mix(in srgb, var(--danger) 7%, var(--bg-input));
  }

  .native-sync__notice {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin: 0;
    padding: 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 0.78rem;
    line-height: 1.45;
  }

  .native-sync__notice :global(svg) {
    flex: 0 0 auto;
    margin-top: 2px;
    color: var(--warning);
  }

  .native-sync__result {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 14px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background: var(--bg-elevated);
  }

  .native-sync__result--summary {
    border-color: color-mix(in srgb, var(--accent) 38%, var(--border-strong));
  }
</style>
