<script lang="ts">
  import NebulaLogo from '#lib/components/NebulaLogo.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { i18n } from '#lib/i18n/i18n.svelte.ts';
  import { StorageError } from '#lib/storage/StorageAdapter.ts';
  import type { AuthController } from './AuthController.svelte.ts';
  import { getAuthController } from './context.ts';

  type ScreenMode = 'loading' | 'setup' | 'login' | 'token' | 'unavailable';

  interface Props {
    mode: ScreenMode;
  }

  let { mode }: Props = $props();
  const auth: AuthController = getAuthController();
  const t = $derived(i18n.catalog);

  let username = $state('admin');
  let password = $state('');
  let confirmPassword = $state('');
  let showPassword = $state(false);
  let busy = $state(false);
  let error = $state<string | null>(null);

  const isSetup = $derived(mode === 'setup');
  const canSubmit = $derived(
    !busy &&
      username.trim().length > 0 &&
      password.length >= (isSetup ? 8 : 1) &&
      (!isSetup || confirmPassword === password)
  );

  function selectLocale(next: 'pt-BR' | 'en'): void {
    if (i18n.locale === next) {
      return;
    }
    i18n.setLocale(next);
    error = null;
  }

  function describe(errorValue: unknown): string {
    if (!(errorValue instanceof StorageError)) {
      return t.auth.genericError;
    }
    switch (errorValue.code) {
      case 'rate_limited':
        return t.auth.rateLimited;
      case 'unauthorized':
        return t.auth.invalidCredentials;
      case 'forbidden':
        return t.auth.setupProtected;
      case 'conflict':
        return isSetup ? t.auth.alreadyConfigured : t.auth.setupNotComplete;
      case 'unavailable':
        return t.auth.serviceUnavailable;
      case 'invalid_request':
        return t.auth.invalidInput;
      default:
        return t.auth.genericError;
    }
  }

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    error = null;
    if (isSetup && password !== confirmPassword) {
      error = t.auth.passwordMismatch;
      return;
    }
    busy = true;
    try {
      if (isSetup) {
        await auth.setup(username.trim(), password);
      } else {
        await auth.login(username.trim(), password);
      }
    } catch (errorValue) {
      error = describe(errorValue);
    } finally {
      busy = false;
    }
  }
</script>

<main class="auth-screen">
  <div class="auth-screen__glow" aria-hidden="true"></div>
  <section class="auth-card" aria-labelledby="auth-title">
    <div class="auth-card__locale" role="group" aria-label={t.language.label}>
      <button
        type="button"
        aria-pressed={i18n.locale === 'en'}
        onclick={() => selectLocale('en')}
      >EN</button>
      <button
        type="button"
        aria-pressed={i18n.locale === 'pt-BR'}
        onclick={() => selectLocale('pt-BR')}
      >PT-BR</button>
    </div>
    <div class="auth-card__brand">
      <NebulaLogo />
    </div>

    {#if mode === 'loading'}
      <div class="auth-card__loading" role="status">
        <span class="auth-card__spinner" aria-hidden="true"></span>
        {t.auth.checking}
      </div>
    {:else if mode === 'unavailable'}
      <p class="auth-card__eyebrow">{t.auth.eyebrow}</p>
      <h1 id="auth-title" class="auth-card__title">{t.auth.unavailableTitle}</h1>
      <p class="auth-card__text">{t.auth.unavailableText}</p>
      {#if auth.loadErrorCode === 'unavailable'}
        <p class="auth-card__error" role="alert">{t.auth.credentialsInvalidFile}</p>
      {/if}
      <button type="button" class="auth-card__submit" onclick={() => void auth.init()}>
        {t.common.tryAgain}
      </button>
    {:else if mode === 'token'}
      <p class="auth-card__eyebrow">{t.auth.eyebrow}</p>
      <h1 id="auth-title" class="auth-card__title">{t.auth.tokenTitle}</h1>
      <p class="auth-card__text">{t.auth.tokenManaged}</p>
      <p class="auth-card__text">{t.auth.tokenSetupHint}</p>
      <div class="auth-card__code">
        <code>Authorization: Bearer &lt;NEBULA_AUTH_TOKEN&gt;</code>
      </div>
    {:else}
      <p class="auth-card__eyebrow">{t.auth.eyebrow}</p>
      <h1 id="auth-title" class="auth-card__title">
        {isSetup ? t.auth.setupTitle : t.auth.loginTitle}
      </h1>
      <p class="auth-card__text">{isSetup ? t.auth.setupText : t.auth.loginText}</p>

      <form class="auth-form" onsubmit={(event) => void submit(event)}>
        <label for="auth-username">{t.auth.username}</label>
        <input
          id="auth-username"
          type="text"
          bind:value={username}
          autocomplete="username"
          maxlength={64}
          disabled={busy}
        />

        <label for="auth-password">{t.auth.password}</label>
        <div class="auth-form__password">
          <input
            id="auth-password"
            type={showPassword ? 'text' : 'password'}
            bind:value={password}
            autocomplete={isSetup ? 'new-password' : 'current-password'}
            maxlength={256}
            disabled={busy}
          />
          <button
            type="button"
            class="auth-form__toggle"
            aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword}
            title={showPassword ? t.auth.hidePassword : t.auth.showPassword}
            onclick={() => (showPassword = !showPassword)}
          >
            <Icon name={showPassword ? 'x' : 'check'} size={15} />
          </button>
        </div>

        {#if isSetup}
          <label for="auth-confirm">{t.auth.confirmPassword}</label>
          <input
            id="auth-confirm"
            type={showPassword ? 'text' : 'password'}
            bind:value={confirmPassword}
            autocomplete="new-password"
            maxlength={256}
            disabled={busy}
          />
          <p class="auth-form__hint">{t.auth.passwordHint}</p>
        {/if}

        {#if error}
          <p class="auth-card__error" role="alert">{error}</p>
        {/if}

        <button
          type="submit"
          class="auth-card__submit"
          disabled={!canSubmit}
          aria-busy={busy}
        >
          {busy
            ? isSetup
              ? t.auth.creating
              : t.auth.signingIn
            : isSetup
              ? t.auth.setupAction
              : t.auth.loginAction}
        </button>
      </form>
    {/if}
  </section>
</main>

<style>
  .auth-screen {
    position: relative;
    min-height: 100vh;
    min-height: 100dvh;
    display: grid;
    place-items: center;
    overflow: hidden;
    padding: 24px;
    background:
      radial-gradient(circle at 18% 12%, rgba(136, 192, 208, 0.16), transparent 36%),
      radial-gradient(circle at 82% 88%, rgba(129, 161, 193, 0.13), transparent 40%),
      #242933;
    color: #eceff4;
  }

  .auth-screen__glow {
    position: absolute;
    width: 520px;
    height: 520px;
    border-radius: 50%;
    background: rgba(94, 129, 172, 0.09);
    filter: blur(80px);
    pointer-events: none;
  }

  .auth-card {
    position: relative;
    z-index: 1;
    width: min(100%, 420px);
    padding: 30px 30px 28px;
    border: 1px solid #3b4252;
    border-radius: 16px;
    background: linear-gradient(180deg, #2e3440 0%, #292f3b 100%);
    box-shadow: 0 24px 64px rgba(10, 12, 18, 0.5);
  }

  .auth-card__locale {
    position: absolute;
    top: 14px;
    right: 14px;
    display: flex;
    gap: 2px;
    padding: 2px;
    border: 1px solid #3b4252;
    border-radius: 6px;
    background: #242933;
  }

  .auth-card__locale button {
    padding: 3px 7px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: #a9b1c2;
    font-size: 0.62rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    cursor: pointer;
  }

  .auth-card__locale button:hover {
    color: #eceff4;
  }

  .auth-card__locale button[aria-pressed='true'] {
    background: #3b4252;
    color: #eceff4;
  }

  .auth-card__brand {
    display: flex;
    justify-content: center;
    margin-bottom: 22px;
    color: #eceff4;
  }

  .auth-card__eyebrow {
    color: #88c0d0;
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  .auth-card__title {
    margin-top: 8px;
    color: #eceff4;
    font-size: 1.35rem;
    font-weight: 680;
    letter-spacing: -0.015em;
  }

  .auth-card__text {
    margin-top: 9px;
    color: #d8dee9;
    font-size: 0.82rem;
    line-height: 1.58;
  }

  .auth-card__text + .auth-card__text {
    margin-top: 10px;
  }

  .auth-card__code {
    margin-top: 14px;
    padding: 10px 12px;
    border: 1px solid #4c566a;
    border-radius: 8px;
    background: #242933;
    color: #a3be8c;
    font-family: var(--font-mono);
    font-size: 0.72rem;
    overflow-wrap: anywhere;
  }

  .auth-form {
    display: flex;
    flex-direction: column;
    margin-top: 20px;
  }

  .auth-form label {
    margin: 12px 0 5px;
    color: #d8dee9;
    font-size: 0.74rem;
    font-weight: 600;
  }

  .auth-form label:first-child {
    margin-top: 0;
  }

  .auth-form input {
    width: 100%;
    height: 38px;
    padding: 0 11px;
    border: 1px solid #4c566a;
    border-radius: 8px;
    outline: none;
    background: #242933;
    color: #eceff4;
    font-size: 0.83rem;
  }

  .auth-form input:focus {
    border-color: #88c0d0;
    box-shadow: 0 0 0 3px rgba(136, 192, 208, 0.18);
  }

  .auth-form__password {
    position: relative;
    display: flex;
  }

  .auth-form__password input {
    padding-right: 42px;
  }

  .auth-form__toggle {
    position: absolute;
    top: 4px;
    right: 4px;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: #81a1c1;
  }

  .auth-form__toggle:hover {
    background: #3b4252;
    color: #eceff4;
  }

  .auth-form__hint {
    margin-top: 6px;
    color: #a9b1c2;
    font-size: 0.7rem;
    line-height: 1.4;
  }

  .auth-card__error {
    margin-top: 12px;
    padding: 9px 11px;
    border: 1px solid rgba(191, 97, 106, 0.65);
    border-radius: 8px;
    background: rgba(191, 97, 106, 0.14);
    color: #f2b8bd;
    font-size: 0.75rem;
    line-height: 1.45;
  }

  .auth-card__submit {
    width: 100%;
    height: 38px;
    margin-top: 18px;
    border: 0;
    border-radius: 8px;
    background: #88c0d0;
    color: #1d222b;
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;
  }

  .auth-card__submit:hover:not(:disabled) {
    background: #9fd0de;
  }

  .auth-card__submit:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .auth-card__loading {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 30px 0 10px;
    color: #d8dee9;
    font-size: 0.82rem;
  }

  .auth-card__spinner {
    width: 16px;
    height: 16px;
    border: 2px solid #4c566a;
    border-top-color: #88c0d0;
    border-radius: 50%;
    animation: auth-spin 0.8s linear infinite;
  }

  @keyframes auth-spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
