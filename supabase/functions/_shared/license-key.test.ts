import {
  isValidLicenseKeyFormat,
  normalizeLicenseKey,
  licenseKeyHint,
} from '../../../packages/shared/src/licensing/index.ts';
import { generateLicenseKey, hashLicenseKey } from './license-key.ts';

Deno.test('generator produces 1000 unique valid license keys', async () => {
  const keys = new Set<string>();
  for (let index = 0; index < 1000; index += 1) {
    const key = generateLicenseKey();
    if (!isValidLicenseKeyFormat(key)) throw new Error(`invalid generated key: ${key}`);
    keys.add(key);
  }
  if (keys.size !== 1000) throw new Error('generated keys repeated');
});

Deno.test('HMAC is deterministic, normalized and pepper-dependent', async () => {
  const pepperA = crypto.getRandomValues(new Uint8Array(32));
  const pepperB = crypto.getRandomValues(new Uint8Array(32));
  const key = generateLicenseKey();
  const upper = key.toUpperCase();
  const normalized = normalizeLicenseKey(key);
  const lowerAliases = `nc-${normalized.toLowerCase().replace(/([0-9a-z])/g, '$1')}`;
  const hashA = await hashLicenseKey(pepperA, upper);
  const hashAgain = await hashLicenseKey(pepperA, lowerAliases);
  const hashB = await hashLicenseKey(pepperB, key);
  if (!/^[0-9a-f]{64}$/.test(hashA)) throw new Error('hash format mismatch');
  if (hashA !== hashAgain) throw new Error('normalization changed hash');
  if (hashA === hashB) throw new Error('pepper did not affect hash');
  if (licenseKeyHint(key).length !== 4) throw new Error('hint length mismatch');
});
