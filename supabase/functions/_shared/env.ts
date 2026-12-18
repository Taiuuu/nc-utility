import { LICENSE_KEY_ID_REGEX } from '../../../packages/shared/src/licensing/constants.ts';

export interface LicensingConfig {
  pepper: Uint8Array;
  signingPrivateKeyB64: string;
  keyId: string;
}

export function loadLicensingConfig(getEnv: (name: string) => string | undefined): LicensingConfig {
  const pepperHex = getEnv('LICENSE_KEY_PEPPER');
  if (!pepperHex || !/^[0-9a-fA-F]+$/.test(pepperHex) || pepperHex.length % 2 !== 0) {
    throw new Error('Licensing configuration is missing or invalid');
  }
  const pepper = Uint8Array.from(pepperHex.match(/.{2}/g)?.map((pair) => parseInt(pair, 16)) ?? []);
  if (pepper.length < 32) {
    throw new Error('Licensing configuration is missing or invalid');
  }

  const signingPrivateKeyB64 = getEnv('LICENSE_SIGNING_PRIVATE_KEY');
  if (
    !signingPrivateKeyB64 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(signingPrivateKeyB64) ||
    signingPrivateKeyB64.length % 4 === 1
  ) {
    throw new Error('Licensing configuration is missing or invalid');
  }

  const keyId = getEnv('LICENSE_SIGNING_KEY_ID');
  if (!keyId || !LICENSE_KEY_ID_REGEX.test(keyId)) {
    throw new Error('Licensing configuration is missing or invalid');
  }

  return { pepper, signingPrivateKeyB64, keyId };
}
