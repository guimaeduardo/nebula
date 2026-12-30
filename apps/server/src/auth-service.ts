import type { Context } from 'hono';
import type { AuthMode, AuthSessionResponse, AuthStatusResponse } from '@nebula/shared';
import { AdminCredentialError, type AdminCredentialStore } from './admin-credentials';
import { digestSecret, hasValidBearerToken } from './auth';
import { WorkspaceError } from './errors';
import { buildSessionCookie, clearSessionCookie, sessionCookieId } from './http-security';
import { SessionStore } from './sessions';

export interface AuthPrincipal {
  kind: 'session' | 'token';
  /** Identificador opaco para rate limiting; nunca contém segredo bruto. */
  key: string;
}

export interface AuthServiceOptions {
  store: AdminCredentialStore;
  overrideToken?: string;
  sessions?: SessionStore;
  now?: () => number;
}

/** Autenticação web: conta local em admin.json, sessão em memória e override opcional. */
export class AuthService {
  readonly store: AdminCredentialStore;
  readonly sessions: SessionStore;
  private readonly overrideToken: string;

  constructor(options: AuthServiceOptions) {
    this.store = options.store;
    this.sessions = options.sessions ?? new SessionStore(options.now);
    this.overrideToken = options.overrideToken?.trim() ?? '';
  }

  get hasOverride(): boolean {
    return this.overrideToken.length > 0;
  }

  authMode(): AuthMode {
    if (this.store.hasAccount) {
      return 'session';
    }
    return this.hasOverride ? 'token' : 'setup';
  }

  status(context: Context): AuthStatusResponse {
    if (this.store.storeStatus === 'invalid') {
      throw new WorkspaceError(
        'unavailable',
        'As credenciais administrativas estão inválidas. Use o token de override ou recupere o arquivo.'
      );
    }
    return {
      setupRequired: !this.store.hasAccount,
      authenticated: this.authenticate(context) !== null,
      authMode: this.authMode()
    };
  }

  authenticate(context: Context): AuthPrincipal | null {
    if (
      this.hasOverride &&
      hasValidBearerToken(context.req.header('Authorization'), this.overrideToken)
    ) {
      return {
        kind: 'token',
        key: `override:${digestSecret(this.overrideToken).toString('hex')}`
      };
    }
    if (this.store.storeStatus !== 'ready') {
      return null;
    }
    const id = sessionCookieId(context);
    if (id === null) {
      return null;
    }
    const username = this.sessions.get(id);
    if (username === null) {
      return null;
    }
    return { kind: 'session', key: `session:${digestSecret(id).toString('hex')}` };
  }

  async setup(context: Context, username: string, password: string): Promise<AuthSessionResponse> {
    this.assertStoreUsable();
    if (this.store.hasAccount) {
      throw new WorkspaceError('conflict', 'A conta administrativa já foi configurada.');
    }
    if (
      this.hasOverride &&
      !hasValidBearerToken(context.req.header('Authorization'), this.overrideToken)
    ) {
      throw new WorkspaceError(
        'forbidden',
        'A criação da conta está protegida por NEBULA_AUTH_TOKEN. Envie o token como Bearer.'
      );
    }
    let record;
    try {
      record = await this.store.create(username, password);
    } catch (error) {
      if (error instanceof AdminCredentialError) {
        if (error.code === 'conflict') {
          throw new WorkspaceError('conflict', error.message);
        }
        if (error.code === 'invalid_request') {
          throw new WorkspaceError('invalid_request', error.message);
        }
      }
      throw new WorkspaceError('unavailable', 'Não foi possível criar a conta administrativa.');
    }
    this.startSession(context, record.username);
    return { authenticated: true, username: record.username };
  }

  login(context: Context, username: string, password: string): AuthSessionResponse {
    this.assertStoreUsable();
    if (!this.store.hasAccount) {
      throw new WorkspaceError('conflict', 'Ainda não existe conta administrativa configurada.');
    }
    if (!this.store.verify(username, password)) {
      throw new WorkspaceError('unauthorized', 'Usuário ou senha inválidos.');
    }
    const recordUsername = this.store.username ?? username.trim();
    this.startSession(context, recordUsername);
    return { authenticated: true, username: recordUsername };
  }

  logout(context: Context): void {
    const id = sessionCookieId(context);
    if (id !== null) {
      this.sessions.revoke(id);
    }
    context.header('Set-Cookie', clearSessionCookie(context));
  }

  setSessionCookie(context: Context, id: string, ttlSeconds: number): void {
    context.header('Set-Cookie', buildSessionCookie(context, id, ttlSeconds));
  }

  private startSession(context: Context, username: string): void {
    const existing = sessionCookieId(context);
    if (existing !== null) {
      this.sessions.revoke(existing);
    }
    const session = this.sessions.create(username);
    this.setSessionCookie(context, session.id, session.ttlSeconds);
  }

  private assertStoreUsable(): void {
    if (this.store.storeStatus === 'invalid') {
      throw new WorkspaceError(
        'unavailable',
        'As credenciais administrativas estão inválidas. Use o token de override ou recupere o arquivo.'
      );
    }
  }
}
