import {
  LICENSE_PUBLIC_KEYS,
  LICENSE_TOKEN_RENEW_GRACE_SECONDS,
  type LicenseErrorCode,
  type LicenseTokenClaims,
} from '../../../packages/shared/src/licensing/index.ts';
import type { LicensingConfig } from './env.ts';
import {
  derivePublicVerifyKey,
  importSigningPrivateKey,
  TokenError,
  verifyLicenseToken,
} from './token.ts';

type DeviceTokenConfig = Pick<LicensingConfig, 'signingPrivateKeyB64' | 'keyId'> & {
  publicKeys?: Readonly<Record<string, string>>;
};

export type DeviceTokenResult =
  { ok: true; claims: LicenseTokenClaims } | { ok: false; code: 'TOKEN_INVALID' | 'TOKEN_EXPIRED' };

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export async function verifyDeviceToken(args: {
  token: string;
  fingerprintHash: string;
  nowSeconds: number;
  config: DeviceTokenConfig;
}): Promise<DeviceTokenResult> {
  const privateKey = await importSigningPrivateKey(args.config.signingPrivateKeyB64);
  const currentPublicKey = await derivePublicVerifyKey(privateKey);
  const encodedPublicKeys = {
    ...LICENSE_PUBLIC_KEYS,
    ...args.config.publicKeys,
  };
  const publicKeys: Record<string, CryptoKey> = {};

  for (const [keyId, encodedKey] of Object.entries(encodedPublicKeys)) {
    publicKeys[keyId] = await crypto.subtle.importKey(
      'spki',
      decodeBase64(encodedKey).slice().buffer,
      { name: 'Ed25519', namedCurve: 'Ed25519' },
      true,
      ['verify'],
    );
  }
  publicKeys[args.config.keyId] = currentPublicKey;

  try {
    const claims = await verifyLicenseToken(args.token, {
      publicKeys,
      nowSeconds: args.nowSeconds,
      expectedFingerprint: args.fingerprintHash,
      maxExpiredAgeSeconds: LICENSE_TOKEN_RENEW_GRACE_SECONDS,
    });
    return { ok: true, claims };
  } catch (error) {
    if (error instanceof TokenError) {
      const code: LicenseErrorCode =
        error.code === 'TOKEN_EXPIRED' ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID';
      return { ok: false, code };
    }
    throw error;
  }
}
