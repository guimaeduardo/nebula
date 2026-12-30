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

export function hasValidBasicToken(header: string | undefined, expectedToken: string): boolean {
  const match = header === undefined ? null : /^Basic[ \t]+([A-Za-z0-9+/]+={0,2})$/i.exec(header);
  if (match === null) {
    return false;
  }
  const decoded = Buffer.from(match[1] ?? '', 'base64').toString('utf8');
  const separator = decoded.indexOf(':');
  if (separator === -1) {
    return false;
  }
  // Qualquer usuário é aceito; o token é a senha.
  return constantTimeEqual(decoded.slice(separator + 1), expectedToken);
}

export function hasValidWebAuthorization(
  header: string | undefined,
  expectedToken: string
): boolean {
  const bearer = hasValidBearerToken(header, expectedToken);
  const basic = hasValidBasicToken(header, expectedToken);
  return bearer || basic;
}
