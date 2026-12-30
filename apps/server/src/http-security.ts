import type { Context } from 'hono';
import { isTrustedProxyRequest } from './client-key';

export const SESSION_COOKIE_NAME = 'nebula_session';

export function parseCookies(header: string | undefined): Map<string, string> {
  const cookies = new Map<string, string>();
  if (header === undefined) {
    return cookies;
  }
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) {
      continue;
    }
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (name.length > 0) {
      cookies.set(name, value);
    }
  }
  return cookies;
}

export function sessionCookieId(context: Context): string | null {
  const value = parseCookies(context.req.header('Cookie')).get(SESSION_COOKIE_NAME);
  return value !== undefined && /^[A-Za-z0-9_-]{32,}$/.test(value) ? value : null;
}

export function isSecureRequest(context: Context): boolean {
  if (new URL(context.req.url).protocol === 'https:') {
    return true;
  }
  const forwardedProto = context.req.header('X-Forwarded-Proto');
  return forwardedProto?.split(',')[0]?.trim().toLowerCase() === 'https';
}

export function buildSessionCookie(
  context: Context,
  id: string,
  maxAgeSeconds: number
): string {
  return [
    `${SESSION_COOKIE_NAME}=${id}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
    ...(isSecureRequest(context) ? ['Secure'] : [])
  ].join('; ');
}

export function clearSessionCookie(context: Context): string {
  return [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    ...(isSecureRequest(context) ? ['Secure'] : [])
  ].join('; ');
}

export function hasAllowedOrigin(
  context: Context,
  trustedProxies: readonly string[] = []
): boolean {
  const origin = context.req.header('Origin');
  if (origin === undefined || origin === '') {
    // Clientes não-navegador (curl, automação) não enviam Origin.
    return true;
  }
  if (origin === 'null') {
    return false;
  }
  let originHost: string;
  try {
    const originUrl = new URL(origin);
    if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') {
      return false;
    }
    originHost = normalizeHost(originUrl.host);
  } catch {
    return false;
  }
  if (originHost.length === 0) {
    return false;
  }

  const allowed = new Set<string>();
  const host = context.req.header('Host');
  if (host !== undefined) {
    const normalized = normalizeHost(host);
    if (normalized.length > 0) {
      allowed.add(normalized);
    }
  }
  try {
    allowed.add(normalizeHost(new URL(context.req.url).host));
  } catch {
    // URL inválida não contribui com hosts permitidos.
  }
  if (isTrustedProxyRequest(context, trustedProxies)) {
    const forwardedHost = context.req.header('X-Forwarded-Host')?.split(',')[0]?.trim();
    if (forwardedHost !== undefined) {
      const normalized = normalizeHost(forwardedHost);
      if (normalized.length > 0) {
        allowed.add(normalized);
      }
    }
  }
  return allowed.has(originHost);
}

function normalizeHost(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (trimmed.length === 0 || /[/\\?#@\s]/.test(trimmed)) {
    return '';
  }
  try {
    const url = new URL(`http://${trimmed}`);
    return stripDefaultPort(url.host);
  } catch {
    return '';
  }
}

function stripDefaultPort(host: string): string {
  return host.replace(/:(80|443)$/, '');
}
