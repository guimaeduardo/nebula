import type { AuthMode, AuthStatusResponse } from '@nebula/shared';
import { StorageError, type StorageAdapter } from '#lib/storage/StorageAdapter.ts';

export type AuthPhase = 'loading' | 'setup' | 'login' | 'token' | 'ready' | 'unavailable';

interface AuthControllerOptions {
  onReady: () => void;
  onLoggedOut: () => void;
}

/** Estado de autenticação web; no desktop o gate é ignorado. */
export class AuthController {
  phase = $state<AuthPhase>('loading');
  authMode = $state<AuthMode>('setup');
  loadErrorCode = $state<string | null>(null);

  constructor(
    private readonly storage: StorageAdapter,
    private readonly options: AuthControllerOptions
  ) {}

  async init(): Promise<void> {
    this.phase = 'loading';
    this.loadErrorCode = null;
    try {
      const status = await this.storage.getAuthStatus();
      this.applyStatus(status);
    } catch (error) {
      this.loadErrorCode = error instanceof StorageError ? error.code : 'unavailable';
      this.phase = 'unavailable';
    }
  }

  async setup(username: string, password: string): Promise<void> {
    await this.storage.setupAdmin(username, password);
    this.phase = 'ready';
    this.options.onReady();
  }

  async login(username: string, password: string): Promise<void> {
    await this.storage.loginAdmin(username, password);
    this.phase = 'ready';
    this.options.onReady();
  }

  async logout(): Promise<void> {
    await this.storage.logoutAdmin();
    this.phase = 'login';
    this.options.onLoggedOut();
  }

  private applyStatus(status: AuthStatusResponse): void {
    this.authMode = status.authMode;
    if (status.authenticated) {
      this.phase = 'ready';
      this.options.onReady();
      return;
    }
    if (status.authMode === 'setup') {
      this.phase = 'setup';
    } else if (status.authMode === 'token') {
      this.phase = 'token';
    } else {
      this.phase = 'login';
    }
  }
}
