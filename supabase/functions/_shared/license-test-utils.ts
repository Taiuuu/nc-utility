import {
  LICENSE_TOKEN_AUDIENCE,
  LICENSE_TOKEN_ISSUER,
  type LicenseTokenClaims,
} from '../../../packages/shared/src/licensing/index.ts';
import { encodeBase64Url } from './base64url.ts';

export const TEST_NOW = 1_800_000_000;
export const TEST_KEY_ID = 'lic-handler-test';
export const TEST_FINGERPRINT = 'a'.repeat(64);
export const TEST_LICENSE_ID = '00000000-0000-4000-8000-000000000101';
export const TEST_DEVICE_ID = '00000000-0000-4000-8000-000000000102';
export const TEST_FEATURES = ['before-after.report', 'monitor.basic', 'tweaks.gaming'];

export async function createSigningFixture() {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519', namedCurve: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const toBase64 = (bytes: ArrayBuffer) => {
    let binary = '';
    for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
    return btoa(binary);
  };
  const privateKeyB64 = toBase64(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const publicKeyB64 = toBase64(await crypto.subtle.exportKey('spki', pair.publicKey));
  const environment = new Map([
    ['LICENSE_KEY_PEPPER', 'ab'.repeat(32)],
    ['LICENSE_SIGNING_PRIVATE_KEY', privateKeyB64],
    ['LICENSE_SIGNING_KEY_ID', TEST_KEY_ID],
  ]);
  return {
    pair,
    privateKeyB64,
    publicKey: pair.publicKey,
    publicKeys: { [TEST_KEY_ID]: publicKeyB64 },
    getEnv: (name: string) => environment.get(name),
    environment,
  };
}

export function testClaims(overrides: Partial<LicenseTokenClaims> = {}): LicenseTokenClaims {
  return {
    iss: LICENSE_TOKEN_ISSUER,
    aud: LICENSE_TOKEN_AUDIENCE,
    sub: TEST_LICENSE_ID,
    jti: '00000000-0000-4000-8000-000000000103',
    iat: TEST_NOW - 60,
    exp: TEST_NOW + 86400,
    dev: TEST_FINGERPRINT,
    plan: 'gaming',
    features: TEST_FEATURES,
    lexp: null,
    v: 1,
    ...overrides,
  };
}

export async function createSignedTestToken(
  pair: CryptoKeyPair,
  claims: Record<string, unknown> = {},
  header: Record<string, unknown> = {},
): Promise<string> {
  const encodedHeader = encodeBase64Url(
    JSON.stringify({ alg: 'EdDSA', typ: 'JWT', kid: TEST_KEY_ID, ...header }),
  );
  const encodedPayload = encodeBase64Url(JSON.stringify({ ...testClaims(), ...claims }));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = await crypto.subtle.sign(
    { name: 'Ed25519' },
    pair.privateKey,
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${encodeBase64Url(new Uint8Array(signature))}`;
}

export function alteredSignature(token: string): string {
  const [header, payload, signature] = token.split('.');
  if (!header || !payload || !signature) throw new Error('test token shape is invalid');
  return `${header}.${payload}.${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`;
}

export function jsonRequest(
  payload: unknown,
  options: { method?: string; contentType?: string } = {},
): Request {
  const method = options.method ?? 'POST';
  return new Request('https://example.test/licensing', {
    method,
    headers: { 'content-type': options.contentType ?? 'application/json' },
    body:
      method === 'GET' || method === 'HEAD'
        ? undefined
        : typeof payload === 'string'
          ? payload
          : JSON.stringify(payload),
  });
}

export async function readJson(response: Response): Promise<unknown> {
  return await response.json();
}
