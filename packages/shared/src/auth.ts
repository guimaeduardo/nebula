export type AuthMode = 'setup' | 'token' | 'session';

export interface AuthStatusResponse {
  setupRequired: boolean;
  authenticated: boolean;
  authMode: AuthMode;
}

export interface SetupAdminRequest {
  username: string;
  password: string;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface AuthSessionResponse {
  authenticated: true;
  username: string;
}
