import type { NativeSyncErrorKind } from './types.ts';

/**
 * Extrai apenas texto sanitizado de uma rejeição do Tauri. O token configurado
 * é mascarado como defesa adicional, mesmo que nunca devesse integrar o erro.
 */
export function sanitizeNativeSyncError(error: unknown, token: string, fallback: string): string {
  let raw = '';
  if (typeof error === 'string') {
    raw = error;
  } else if (error instanceof Error) {
    raw = error.message;
  }
  raw = raw.trim();
  const secret = token.trim();
  if (secret.length > 0 && raw.length > 0) {
    raw = raw.split(secret).join('••••');
  }
  return raw.length > 0 ? raw : fallback;
}

export function classifyNativeSyncError(message: string): NativeSyncErrorKind {
  const normalized = message.toLocaleLowerCase();
  if (
    normalized.includes('token de sync') ||
    normalized.includes('token inválido') ||
    normalized.includes('token invalido') ||
    normalized.includes('401') ||
    normalized.includes('unauthorized')
  ) {
    return 'unauthorized';
  }
  if (
    normalized.includes('desabilitado') ||
    normalized.includes('indisponível') ||
    normalized.includes('indisponivel') ||
    normalized.includes('503') ||
    normalized.includes('sync_disabled') ||
    normalized.includes('unavailable')
  ) {
    return 'unavailable';
  }
  if (
    normalized.includes('sincronização em andamento') ||
    normalized.includes('sincronizacao em andamento') ||
    normalized.includes('sync_locked')
  ) {
    return 'locked';
  }
  if (
    normalized.includes('estado de sync') ||
    normalized.includes('estado do sync') ||
    normalized.includes('estado local') ||
    normalized.includes('.nebula')
  ) {
    return 'state';
  }
  if (
    normalized.includes('url do servidor') ||
    normalized.includes('url http') ||
    normalized.includes('configuração de') ||
    normalized.includes('configuracao de')
  ) {
    return 'config';
  }
  if (
    normalized.includes('comunicar com o servidor') ||
    normalized.includes('servidor de sync') ||
    normalized.includes('rede')
  ) {
    return 'network';
  }
  return 'unknown';
}
