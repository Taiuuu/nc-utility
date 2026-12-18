import {
  LICENSE_TOKEN_AUDIENCE,
  LICENSE_TOKEN_ISSUER,
  type LicenseTokenClaims,
} from '../../../packages/shared/src/licensing/index.ts';
import { verifyDeviceToken } from './license-session.ts';
import { signLicenseToken } from './token.ts';

const KEY_ID = 'lic-session-test';
const FINGERPRINT = 'a'.repeat(64);
const NOW = 1_800_000_000;

function toBase64(bytes: ArrayBuffer): string {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function claims(overrides: Partial<LicenseTokenClaims> = {}): LicenseTokenClaims {
  return {
    iss: LICENSE_TOKEN_ISSUER,
    aud: LICENSE_TOKEN_AUDIENCE,
    sub: '00000000-0000-4000-8000-000000000001',
    jti: '00000000-0000-4000-8000-000000000002',
    iat: NOW - 100,
    exp: NOW - 1,
    dev: FINGERPRINT,
    plan: 'gaming',
    features: ['monitor.basic'],
    lexp: null,
    v: 1,
    ...overrides,
  };
}

Deno.test(
  'device token verifier derives the current key and allows grace only for its device',
  async () => {
    const pair = await crypto.subtle.generateKey({ name: 'Ed25519', namedCurve: 'Ed25519' }, true, [
      'sign',
      'verify',
    ]);
    const token = await signLicenseToken({
      claims: claims(),
      privateKey: pair.privateKey,
      keyId: KEY_ID,
    });
    const config = {
      keyId: KEY_ID,
      signingPrivateKeyB64: toBase64(await crypto.subtle.exportKey('pkcs8', pair.privateKey)),
      publicKeys: {
        [KEY_ID]: toBase64(await crypto.subtle.exportKey('spki', pair.publicKey)),
      },
    };

    const accepted = await verifyDeviceToken({
      token,
      fingerprintHash: FINGERPRINT,
      nowSeconds: NOW,
      config,
    });
    if (!accepted.ok || accepted.claims.sub !== claims().sub) {
      throw new Error('token inside the renewal grace was not accepted');
    }

    const wrongDevice = await verifyDeviceToken({
      token,
      fingerprintHash: 'b'.repeat(64),
      nowSeconds: NOW,
      config,
    });
    if (wrongDevice.ok || wrongDevice.code !== 'TOKEN_INVALID') {
      throw new Error('token for another device was accepted');
    }

    const expired = await verifyDeviceToken({
      token,
      fingerprintHash: FINGERPRINT,
      nowSeconds: NOW + 30 * 86400,
      config,
    });
    if (expired.ok || expired.code !== 'TOKEN_EXPIRED') {
      throw new Error('token beyond renewal grace was not classified as expired');
    }

    const [header, payload, signature] = token.split('.');
    if (!header || !payload || !signature) throw new Error('unexpected compact token');
    const invalidSignature = `${header}.${payload}.${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`;
    const invalid = await verifyDeviceToken({
      token: invalidSignature,
      fingerprintHash: FINGERPRINT,
      nowSeconds: NOW,
      config,
    });
    if (invalid.ok || invalid.code !== 'TOKEN_INVALID') {
      throw new Error('invalid signature in grace was accepted');
    }
  },
);
