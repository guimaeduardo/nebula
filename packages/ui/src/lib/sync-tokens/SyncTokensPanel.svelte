<script lang="ts">
  import { onMount } from 'svelte';
  import type { CreateSyncTokenResponse, SyncTokenMetadata } from '@nebula/shared';
  import Icon from '#lib/components/Icon.svelte';
  import { formatDateTime } from '#lib/i18n/formatters.ts';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { getStorageAdapter } from '#lib/storage/context.ts';
  import { StorageError } from '#lib/storage/StorageAdapter.ts';

  type ErrorKind = 'adminUnavailable' | 'adminRequired' | 'rateLimited' | 'unavailable' | 'generic';

  const storage = getStorageAdapter();
  const t = $derived(i18n.catalog);
  const locale = $derived(i18n.locale);

  let loading = $state(true);
  let loaded = $state(false);
  let loadError = $state<ErrorKind | null>(null);
  let tokens = $state<SyncTokenMetadata[]>([]);
  let staticTokenConfigured = $state(false);

  let label = $state('');
  let creating = $state(false);
  let createError = $state<ErrorKind | null>(null);

  let revealed = $state<CreateSyncTokenResponse | null>(null);
  let copied = $state(false);
  let copyError = $state(false);

  let pendingRevokeId = $state<string | null>(null);
  let revokingId = $state<string | null>(null);
  let revokeError = $state<ErrorKind | null>(null);

  const canCreate = $derived(
    loaded && !loading && !creating && label.trim().length > 0 && revealed === null
  );

  function classifyError(error: unknown): ErrorKind {
    if (error instanceof StorageError) {
      if (error.code === 'forbidden') {
        return 'adminUnavailable';
      }
      if (error.code === 'unauthorized') {
        return 'adminRequired';
      }
      if (error.code === 'rate_limited') {
        return 'rateLimited';
      }
      if (error.code === 'unavailable') {
        return 'unavailable';
      }
    }
    return 'generic';
  }

  function messageFor(kind: ErrorKind, generic: string): string {
    switch (kind) {
      case 'adminUnavailable':
        return t.settings.syncTokens.adminUnavailable;
      case 'adminRequired':
        return t.settings.syncTokens.adminRequired;
      case 'rateLimited':
        return t.settings.syncTokens.rateLimited;
      case 'unavailable':
        return t.settings.syncTokens.serviceUnavailable;
      default:
        return generic;
    }
  }

  async function load(): Promise<void> {
    loading = true;
    loadError = null;
    try {
      const response = await storage.listSyncTokens();
      tokens = response.tokens;
      staticTokenConfigured = response.staticTokenConfigured;
      loaded = true;
    } catch (error) {
      loadError = classifyError(error);
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void load();
  });

  async function createToken(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!canCreate) {
      return;
    }
    creating = true;
    createError = null;
    copied = false;
    copyError = false;
    try {
      const created = await storage.createSyncToken({ label: label.trim() });
      revealed = created;
      tokens = [created.syncToken, ...tokens.filter((token) => token.id !== created.syncToken.id)];
      label = '';
    } catch (error) {
      createError = classifyError(error);
    } finally {
      creating = false;
    }
  }

  function dismissReveal(): void {
    revealed = null;
    copied = false;
    copyError = false;
  }

  async function copyRevealed(): Promise<void> {
    const token = revealed?.token;
    if (token === undefined) {
      return;
    }
    copied = false;
    copyError = false;
    try {
      if (navigator.clipboard?.writeText === undefined) {
        throw new Error('Clipboard indisponível.');
      }
      await navigator.clipboard.writeText(token);
      copied = true;
    } catch {
      copyError = true;
    }
  }

  function selectToken(event: FocusEvent): void {
    (event.currentTarget as HTMLInputElement).select();
  }

  function requestRevoke(token: SyncTokenMetadata): void {
    pendingRevokeId = token.id;
    revokeError = null;
  }

  function cancelRevoke(): void {
    if (revokingId === null) {
      pendingRevokeId = null;
      revokeError = null;
    }
  }

  async function confirmRevoke(token: SyncTokenMetadata): Promise<void> {
    if (revokingId !== null) {
      return;
    }
    revokingId = token.id;
    revokeError = null;
    try {
      await storage.revokeSyncToken(token.id);
      tokens = tokens.filter((candidate) => candidate.id !== token.id);
      if (revealed?.syncToken.id === token.id) {
        dismissReveal();
      }
      pendingRevokeId = null;
    } catch (error) {
      revokeError = classifyError(error);
    } finally {
      revokingId = null;
    }
  }

  function isExpired(token: SyncTokenMetadata): boolean {
    return token.expiresAt !== null && Date.parse(token.expiresAt) <= Date.now();
  }
</script>

<section class="sync-tokens" aria-labelledby="sync-tokens-title">
  <header class="sync-tokens__header">
    <h2 id="sync-tokens-title" class="sync-tokens__title">
      <Icon name="link" size={16} />
      {t.settings.syncTokens.title}
    </h2>
    <p>{t.settings.syncTokens.intro}</p>
  </header>

  {#if staticTokenConfigured}
    <p class="sync-tokens__notice" role="note">
      <Icon name="warning" size={14} />
      <span>{t.settings.syncTokens.staticToken}</span>
    </p>
  {/if}

  {#if loading}
    <p class="sync-tokens__muted" role="status">{t.settings.syncTokens.loading}</p>
  {:else if loadError !== null}
    <div class="sync-tokens__error" role="alert">
      <p>{messageFor(loadError, t.settings.syncTokens.loadError)}</p>
      <button type="button" class="sync-tokens__button" onclick={() => void load()}>
        {t.common.tryAgain}
      </button>
    </div>
  {:else}
    <div class="sync-tokens__create">
      <h3>{t.settings.syncTokens.createTitle}</h3>
      {#if revealed !== null}
        <div class="sync-tokens__reveal" role="region" aria-label={t.settings.syncTokens.revealTitle}>
          <h4>
            <Icon name="warning" size={14} />
            {t.settings.syncTokens.revealTitle}
          </h4>
          <p>{t.settings.syncTokens.revealText}</p>
          <div class="sync-tokens__secret">
            <input
              type="text"
              readonly
              value={revealed.token}
              aria-label={t.settings.syncTokens.revealTitle}
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              onfocus={selectToken}
            />
            <button
              type="button"
              class="sync-tokens__button sync-tokens__button--primary"
              onclick={() => void copyRevealed()}
            >
              <Icon name="copy" size={14} />
              {t.settings.syncTokens.copy}
            </button>
          </div>
          {#if copied}
            <p class="sync-tokens__success" role="status">{t.settings.syncTokens.copied}</p>
          {/if}
          {#if copyError}
            <p class="sync-tokens__error-text" role="alert">{t.settings.syncTokens.copyError}</p>
          {/if}
          <button type="button" class="sync-tokens__button" onclick={dismissReveal}>
            {t.settings.syncTokens.dismissReveal}
          </button>
        </div>
      {:else}
        <form class="sync-tokens__form" onsubmit={(event) => void createToken(event)}>
          <label for="sync-token-label">{t.settings.syncTokens.label}</label>
          <div class="sync-tokens__form-row">
            <input
              id="sync-token-label"
              type="text"
              bind:value={label}
              maxlength={80}
              placeholder={t.settings.syncTokens.labelPlaceholder}
              autocomplete="off"
              disabled={creating}
            />
            <button
              type="submit"
              class="sync-tokens__button sync-tokens__button--primary"
              disabled={!canCreate}
              aria-busy={creating}
            >
              {creating ? t.settings.syncTokens.creating : t.settings.syncTokens.create}
            </button>
          </div>
          <p class="sync-tokens__hint">{t.settings.syncTokens.labelHint}</p>
          {#if createError !== null}
            <p class="sync-tokens__error-text" role="alert">
              {messageFor(createError, t.settings.syncTokens.createError)}
            </p>
          {/if}
        </form>
      {/if}
    </div>

    <div class="sync-tokens__list">
      <div class="sync-tokens__list-header">
        <h3>{t.settings.syncTokens.listTitle}</h3>
        <p>{t.settings.syncTokens.listHint}</p>
      </div>
      {#if tokens.length === 0}
        <p class="sync-tokens__muted">{t.settings.syncTokens.empty}</p>
      {:else}
        <ul>
          {#each tokens as token (token.id)}
            <li class="sync-token">
              <div class="sync-token__main">
                <div class="sync-token__identity">
                  <strong>{token.label}</strong>
                  <code>{token.prefix}••••••••••••</code>
                </div>
                <dl class="sync-token__meta">
                  <div>
                    <dt>{t.settings.syncTokens.created}</dt>
                    <dd>{formatDateTime(token.createdAt, locale)}</dd>
                  </div>
                  <div>
                    <dt>{t.settings.syncTokens.lastUsed}</dt>
                    <dd>
                      {token.lastUsedAt === null
                        ? t.settings.syncTokens.never
                        : formatDateTime(token.lastUsedAt, locale)}
                    </dd>
                  </div>
                  <div>
                    <dt>{t.settings.syncTokens.expires}</dt>
                    <dd class:sync-token__expired={isExpired(token)}>
                      {token.expiresAt === null
                        ? t.settings.syncTokens.noExpiry
                        : isExpired(token)
                          ? `${t.settings.syncTokens.expired} · ${formatDateTime(token.expiresAt, locale)}`
                          : formatDateTime(token.expiresAt, locale)}
                    </dd>
                  </div>
                </dl>
              </div>
              <div class="sync-token__actions">
                {#if pendingRevokeId === token.id}
                  <div class="sync-token__confirm" role="alertdialog" aria-label={t.settings.syncTokens.revokeConfirmTitle}>
                    <p>{t.settings.syncTokens.revokeConfirmTitle}</p>
                    <p>{t.settings.syncTokens.revokeConfirmMessage(token.label)}</p>
                    {#if revokeError !== null}
                      <p class="sync-tokens__error-text" role="alert">
                        {messageFor(revokeError, t.settings.syncTokens.revokeError)}
                      </p>
                    {/if}
                    <div class="sync-token__confirm-actions">
                      <button
                        type="button"
                        class="sync-tokens__button"
                        disabled={revokingId !== null}
                        onclick={cancelRevoke}
                      >
                        {t.common.cancel}
                      </button>
                      <button
                        type="button"
                        class="sync-tokens__button sync-tokens__button--danger"
                        disabled={revokingId !== null}
                        aria-busy={revokingId === token.id}
                        onclick={() => void confirmRevoke(token)}
                      >
                        {revokingId === token.id
                          ? t.settings.syncTokens.revoking
                          : t.settings.syncTokens.revokeConfirmAction}
                      </button>
                    </div>
                  </div>
                {:else}
                  <button
                    type="button"
                    class="sync-tokens__button sync-tokens__button--danger"
                    onclick={() => requestRevoke(token)}
                  >
                    <Icon name="trash" size={14} />
                    {t.settings.syncTokens.revoke}
                  </button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}
</section>

<style>
  .sync-tokens {
    display: flex;
    flex-direction: column;
    gap: 18px;
    min-width: 0;
  }

  .sync-tokens__header h2,
  .sync-tokens__create h3,
  .sync-tokens__list h3,
  .sync-tokens__reveal h4 {
    display: flex;
    align-items: center;
    gap: 7px;
    font-weight: 650;
  }

  .sync-tokens__header h2 {
    font-size: 1rem;
  }

  .sync-tokens__header p,
  .sync-tokens__hint,
  .sync-tokens__list-header p,
  .sync-tokens__reveal p,
  .sync-tokens__muted {
    margin-top: 6px;
    color: var(--text-secondary);
    font-size: 0.78rem;
    line-height: 1.5;
  }

  .sync-tokens__notice {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    padding: 9px 11px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 0.76rem;
    line-height: 1.45;
  }

  .sync-tokens__notice :global(svg) {
    flex: 0 0 auto;
    margin-top: 2px;
  }

  .sync-tokens__create,
  .sync-tokens__list {
    min-width: 0;
  }

  .sync-tokens__create h3,
  .sync-tokens__list h3,
  .sync-tokens__reveal h4 {
    font-size: 0.84rem;
  }

  .sync-tokens__form {
    margin-top: 10px;
  }

  .sync-tokens__form label {
    display: block;
    margin-bottom: 5px;
    color: var(--text-secondary);
    font-size: 0.74rem;
    font-weight: 600;
  }

  .sync-tokens__form-row,
  .sync-tokens__secret {
    display: flex;
    gap: 8px;
    align-items: stretch;
  }

  .sync-tokens__form-row input,
  .sync-tokens__secret input {
    flex: 1 1 auto;
    min-width: 0;
    height: 34px;
    padding: 0 10px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 0.8rem;
  }

  .sync-tokens__secret input {
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 0.74rem;
  }

  .sync-tokens__reveal {
    margin-top: 10px;
    padding: 12px;
    border: 1px solid var(--border-accent);
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--accent) 7%, var(--bg-input));
  }

  .sync-tokens__reveal h4 {
    color: var(--text-primary);
  }

  .sync-tokens__secret {
    margin: 10px 0;
  }

  .sync-tokens__button {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 32px;
    padding: 0 11px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 0.75rem;
    font-weight: 600;
    white-space: nowrap;
  }

  .sync-tokens__button:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .sync-tokens__button:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .sync-tokens__button--primary {
    border-color: var(--border-accent);
    background: var(--accent);
    color: var(--accent-contrast, #fff);
  }

  .sync-tokens__button--primary:hover:not(:disabled) {
    background: color-mix(in srgb, var(--accent) 86%, #000);
  }

  .sync-tokens__button--danger {
    color: var(--danger);
    border-color: color-mix(in srgb, var(--danger) 55%, var(--border-strong));
  }

  .sync-tokens__button--danger:hover:not(:disabled) {
    background: color-mix(in srgb, var(--danger) 10%, var(--bg-input));
  }

  .sync-tokens__list {
    margin-top: 2px;
  }

  .sync-tokens__list ul {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
  }

  .sync-token {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 11px 12px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--bg-input);
  }

  .sync-token__main {
    display: flex;
    flex-direction: column;
    gap: 9px;
    min-width: 0;
  }

  .sync-token__identity {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px 10px;
  }

  .sync-token__identity strong {
    font-size: 0.82rem;
    overflow-wrap: anywhere;
  }

  .sync-token__identity code {
    color: var(--text-secondary);
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 0.72rem;
    overflow-wrap: anywhere;
  }

  .sync-token__meta {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px 12px;
    margin: 0;
  }

  .sync-token__meta dt {
    color: var(--text-tertiary, var(--text-secondary));
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .sync-token__meta dd {
    margin: 2px 0 0;
    color: var(--text-secondary);
    font-size: 0.73rem;
    overflow-wrap: anywhere;
  }

  .sync-token__meta dd.sync-token__expired {
    color: var(--danger);
  }

  .sync-token__actions {
    display: flex;
    justify-content: flex-end;
  }

  .sync-token__confirm {
    flex: 1 1 auto;
    padding: 10px;
    border: 1px solid color-mix(in srgb, var(--danger) 45%, var(--border-subtle));
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--danger) 6%, var(--bg-elevated));
    font-size: 0.75rem;
    line-height: 1.45;
  }

  .sync-token__confirm > p + p {
    margin-top: 4px;
    color: var(--text-secondary);
  }

  .sync-token__confirm-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 10px;
  }

  .sync-tokens__error {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding: 12px;
    border: 1px solid color-mix(in srgb, var(--danger) 50%, var(--border-subtle));
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--danger) 7%, var(--bg-input));
    color: var(--text-primary);
    font-size: 0.78rem;
    line-height: 1.5;
  }

  .sync-tokens__error-text {
    margin-top: 8px;
    color: var(--danger);
    font-size: 0.75rem;
    line-height: 1.45;
  }

  .sync-tokens__success {
    margin-bottom: 8px;
    color: var(--success, var(--accent));
    font-size: 0.75rem;
  }

  @media (max-width: 560px) {
    .sync-tokens__form-row,
    .sync-tokens__secret {
      flex-wrap: wrap;
    }

    .sync-tokens__form-row input,
    .sync-tokens__secret input {
      flex-basis: 100%;
    }

    .sync-token__meta {
      grid-template-columns: 1fr;
    }
  }
</style>
