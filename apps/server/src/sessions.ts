import { randomBytes } from 'node:crypto';
import { digestSecret } from './auth';

const DEFAULT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 100;

interface SessionRecord {
  username: string;
  createdAt: number;
  expiresAt: number;
}

export interface CreatedSession {
  id: string;
  expiresAt: number;
  ttlSeconds: number;
}

/** Sessões administrativas em memória; reiniciar o servidor exige novo login. */
export class SessionStore {
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly now: () => number;
  private readonly ttlMs: number;

  constructor(now: () => number = Date.now, ttlMs = DEFAULT_SESSION_TTL_MS) {
    this.now = now;
    this.ttlMs = ttlMs;
  }

  create(username: string): CreatedSession {
    const now = this.now();
    this.prune(now);
    if (this.sessions.size >= MAX_SESSIONS) {
      const oldest = [...this.sessions.entries()].sort(
        (left, right) => left[1].createdAt - right[1].createdAt
      )[0];
      if (oldest !== undefined) {
        this.sessions.delete(oldest[0]);
      }
    }
    const id = randomBytes(32).toString('base64url');
    const expiresAt = now + this.ttlMs;
    this.sessions.set(sessionKey(id), { username, createdAt: now, expiresAt });
    return { id, expiresAt, ttlSeconds: Math.floor(this.ttlMs / 1000) };
  }

  get(id: string): string | null {
    const key = sessionKey(id);
    const record = this.sessions.get(key);
    if (record === undefined) {
      return null;
    }
    if (this.now() >= record.expiresAt) {
      this.sessions.delete(key);
      return null;
    }
    return record.username;
  }

  revoke(id: string): void {
    this.sessions.delete(sessionKey(id));
  }

  private prune(now: number): void {
    for (const [key, record] of this.sessions) {
      if (now >= record.expiresAt) {
        this.sessions.delete(key);
      }
    }
  }
}

function sessionKey(id: string): string {
  return digestSecret(id).toString('hex');
}
