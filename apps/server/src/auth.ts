import { createHash, timingSafeEqual } from 'node:crypto';

export function constantTimeEqual(supplied: string, expected: string): boolean {
  const suppliedDigest = digestSecret(supplied);
  const expectedDigest = digestSecret(expected);
  return timingSafeEqual(suppliedDigest, expectedDigest);
}

export function digestSecret(secret: string): Buffer {
  return createHash('sha256').update(secret, 'utf8').digest();
}

export function hasValidBearerToken(header: string | undefined, expectedToken: string): boolean {
  const match = header === undefined ? null : /^Bearer[ \t]+(.+)$/i.exec(header);
  return match !== null && constantTimeEqual(match[1] ?? '', expectedToken);
}
