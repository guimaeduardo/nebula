export interface RateLimitRule {
  limit: number;
  windowMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

export const RATE_LIMIT_RULES = {
  adminAuthFailure: { limit: 10, windowMs: 15 * 60_000 },
  adminRequest: { limit: 120, windowMs: 60_000 },
  adminMutation: { limit: 30, windowMs: 60_000 },
  syncAuthFailure: { limit: 10, windowMs: 15 * 60_000 },
  syncRequest: { limit: 3000, windowMs: 60_000 }
} as const satisfies Record<string, RateLimitRule>;

const PRUNE_THRESHOLD = 4096;

/**
 * Limitador de janela fixa em memória. O relógio é injetado para testes e o
 * processo único do servidor é a unidade de contagem (reinicia no restart).
 */
export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /** Verifica se a chave já está bloqueada sem consumir uma tentativa. */
  peek(key: string, rule: RateLimitRule): RateLimitDecision {
    const now = this.now();
    const bucket = this.buckets.get(key);
    if (bucket === undefined || now >= bucket.resetAt) {
      if (bucket !== undefined) {
        this.buckets.delete(key);
      }
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (bucket.count >= rule.limit) {
      return { allowed: false, retryAfterSeconds: retryAfterSeconds(bucket.resetAt, now) };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  /** Consome uma tentativa quando a chave ainda não atingiu o limite. */
  consume(key: string, rule: RateLimitRule): RateLimitDecision {
    const now = this.now();
    if (this.buckets.size >= PRUNE_THRESHOLD) {
      this.prune(now);
    }
    const current = this.buckets.get(key);
    const bucket =
      current === undefined || now >= current.resetAt
        ? { count: 0, resetAt: now + rule.windowMs }
        : current;
    if (bucket.count >= rule.limit) {
      return { allowed: false, retryAfterSeconds: retryAfterSeconds(bucket.resetAt, now) };
    }
    bucket.count += 1;
    this.buckets.set(key, bucket);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  clear(): void {
    this.buckets.clear();
  }

  private prune(now: number): void {
    for (const [key, bucket] of this.buckets) {
      if (now >= bucket.resetAt) {
        this.buckets.delete(key);
      }
    }
  }
}

function retryAfterSeconds(resetAt: number, now: number): number {
  return Math.max(1, Math.ceil((resetAt - now) / 1000));
}
