import { timingSafeEqual } from 'node:crypto';
import { digestSecret } from '../auth';
import type { SyncTokenStore } from './store';

const BEARER_PATTERN = /^Bearer[ \t]+(.+)$/i;

export interface SyncAuthMatch {
  kind: 'static' | 'stored';
  /** Presente apenas para tokens armazenados; usado para atualizar lastUsedAt. */
  id: string | null;
  /** SHA-256 hexadecimal do token apresentado; nunca o valor bruto. */
  fingerprint: string;
}

/**
 * Valida credenciais de sync contra o token estático e todos os tokens ativos
 * armazenados. Todos os candidatos são comparados com timingSafeEqual; não há
 * saída antecipada ao encontrar um match.
 */
export class SyncTokenAuthenticator {
  private readonly staticDigest: Buffer | null;
  private readonly store: SyncTokenStore | null;

  constructor(staticToken: string | undefined, store: SyncTokenStore | null) {
    const trimmed = staticToken?.trim() ?? '';
    this.staticDigest = trimmed.length > 0 ? digestSecret(trimmed) : null;
    this.store = store;
  }

  get hasStaticToken(): boolean {
    return this.staticDigest !== null;
  }

  hasAnyActiveToken(nowMs: number): boolean {
    // Um store indisponível não pode autenticar; o token estático continua válido.
    return this.staticDigest !== null || (this.store?.hasActiveTokens(nowMs) ?? false);
  }

  authenticate(
    authorization: string | undefined,
    explicitToken: string | undefined,
    nowMs: number
  ): SyncAuthMatch | null {
    const supplied: string[] = [];
    const bearer = authorization === undefined ? null : BEARER_PATTERN.exec(authorization);
    if (bearer?.[1] !== undefined && bearer[1].length > 0) {
      supplied.push(bearer[1]);
    }
    if (explicitToken !== undefined && explicitToken.length > 0) {
      supplied.push(explicitToken);
    }
    if (supplied.length === 0) {
      return null;
    }

    const candidates: Array<{ kind: 'static' | 'stored'; id: string | null; digest: Buffer }> = [];
    for (const candidate of this.store?.activeCandidates(nowMs) ?? []) {
      candidates.push({ kind: 'stored', id: candidate.id, digest: candidate.digest });
    }
    if (this.staticDigest !== null) {
      candidates.push({ kind: 'static', id: null, digest: this.staticDigest });
    }
    if (candidates.length === 0) {
      return null;
    }

    const suppliedDigests = supplied.map((token) => digestSecret(token));
    let matchedSupplied = -1;
    let matchedCandidate = -1;
    // Não interromper ao encontrar um match: o laço percorre todas as
    // combinações ativas para não revelar a posição do candidato correto.
    for (let suppliedIndex = 0; suppliedIndex < suppliedDigests.length; suppliedIndex += 1) {
      const suppliedDigest = suppliedDigests[suppliedIndex] ?? Buffer.alloc(0);
      for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex += 1) {
        const candidate = candidates[candidateIndex];
        if (candidate === undefined) {
          continue;
        }
        const equal = timingSafeEqual(suppliedDigest, candidate.digest);
        if (equal && matchedCandidate === -1) {
          matchedSupplied = suppliedIndex;
          matchedCandidate = candidateIndex;
        }
      }
    }

    if (matchedCandidate === -1 || matchedSupplied === -1) {
      return null;
    }
    const candidate = candidates[matchedCandidate];
    const digest = suppliedDigests[matchedSupplied];
    if (candidate === undefined || digest === undefined) {
      return null;
    }
    return {
      kind: candidate.kind,
      id: candidate.id,
      fingerprint: digest.toString('hex')
    };
  }
}
