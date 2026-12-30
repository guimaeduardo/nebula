import { isIP } from 'node:net';
import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';

interface ParsedProxy {
  raw: string;
  family: 4 | 6 | null;
  address: string;
  network: number | null;
  mask: number | null;
}

function normalizeAddress(address: string): string {
  const trimmed = address.trim().toLowerCase();
  return trimmed.startsWith('::ffff:') && isIP(trimmed.slice(7)) === 4
    ? trimmed.slice(7)
    : trimmed;
}

function ipv4ToNumber(address: string): number | null {
  const parts = address.split('.');
  if (parts.length !== 4) {
    return null;
  }
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const octet = Number(part);
    if (octet > 255) {
      return null;
    }
    value = (value * 256) + octet;
  }
  return value >>> 0;
}

function parseTrustedProxy(entry: string): ParsedProxy | null {
  const raw = normalizeAddress(entry);
  if (raw.length === 0) {
    return null;
  }
  const [address, bits] = raw.split('/');
  if (address === undefined) {
    return null;
  }
  const family = isIP(address);
  if (family !== 4 && family !== 6) {
    return null;
  }
  if (bits === undefined) {
    return { raw, family, address, network: null, mask: null };
  }
  if (family !== 4 || !/^\d{1,2}$/.test(bits)) {
    return { raw, family, address, network: null, mask: null };
  }
  const prefix = Number(bits);
  if (prefix < 0 || prefix > 32) {
    return null;
  }
  const base = ipv4ToNumber(address);
  if (base === null) {
    return null;
  }
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return { raw, family: 4, address, network: (base & mask) >>> 0, mask };
}

function isTrusted(address: string, proxies: readonly ParsedProxy[]): boolean {
  const normalized = normalizeAddress(address);
  const family = isIP(normalized);
  if (family === 0) {
    return false;
  }
  for (const proxy of proxies) {
    if (proxy.family !== family) {
      continue;
    }
    if (proxy.network === null || proxy.mask === null) {
      if (normalized === proxy.address) {
        return true;
      }
      continue;
    }
    const value = ipv4ToNumber(normalized);
    if (value !== null && ((value & proxy.mask) >>> 0) === proxy.network) {
      return true;
    }
  }
  return false;
}

export function isTrustedProxyRequest(
  context: Context,
  trustedProxies: readonly string[] = []
): boolean {
  const remote = remoteAddress(context);
  if (remote === null) {
    return false;
  }
  const proxies = trustedProxies
    .map(parseTrustedProxy)
    .filter((proxy): proxy is ParsedProxy => proxy !== null);
  return isTrusted(normalizeAddress(remote), proxies);
}

function remoteAddress(context: Context): string | null {
  try {
    const address = getConnInfo(context).remote.address;
    return typeof address === 'string' && address.length > 0 ? address : null;
  } catch {
    // app.request() em testes não possui socket; o chamador usa a chave opaca.
    return null;
  }
}

/**
 * Resolve a identidade de rede usada apenas para rate limiting. Endereços
 * encaminhados só são aceitos quando a conexão vem de um proxy confiável.
 */
export function resolveClientKey(
  context: Context,
  trustedProxies: readonly string[] = []
): string {
  const remote = remoteAddress(context);
  if (remote === null) {
    return 'unknown';
  }
  const normalizedRemote = normalizeAddress(remote);
  const proxies = trustedProxies
    .map(parseTrustedProxy)
    .filter((proxy): proxy is ParsedProxy => proxy !== null);
  if (!isTrusted(normalizedRemote, proxies)) {
    return normalizedRemote;
  }

  const forwarded = (context.req.header('X-Forwarded-For') ?? '')
    .split(',')
    .map((part) => normalizeAddress(part))
    .filter((part) => isIP(part) !== 0);
  for (let index = forwarded.length - 1; index >= 0; index -= 1) {
    const candidate = forwarded[index];
    if (candidate !== undefined && !isTrusted(candidate, proxies)) {
      return candidate;
    }
  }
  return forwarded[0] ?? normalizedRemote;
}
