import {
  LICENSE_KEY_ALPHABET,
  computeLicenseKeyChecksum,
  formatLicenseKey,
  normalizeLicenseKey,
} from '../../../packages/shared/src/licensing/index.ts';

export { normalizeLicenseKey } from '../../../packages/shared/src/licensing/index.ts';

export function generateLicenseKey(): string {
  const payload = new Array<string>(15);
  for (let index = 0; index < payload.length; index += 1) {
    let randomIndex = 32;
    while (randomIndex >= 32) {
      const random = crypto.getRandomValues(new Uint8Array(1))[0];
      if (random !== undefined) randomIndex = random & 31;
    }
    payload[index] = LICENSE_KEY_ALPHABET[randomIndex] ?? '';
  }
  const normalized = `${payload.join('')}${computeLicenseKeyChecksum(payload.join(''))}`;
  return formatLicenseKey(normalized);
}

export async function hashLicenseKey(pepper: Uint8Array, key: string): Promise<string> {
  const normalized = normalizeLicenseKey(key);
  const keyBytes = new TextEncoder().encode(normalized).slice();
  const subtleKey = await crypto.subtle.importKey(
    'raw',
    pepper.slice().buffer,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', subtleKey, keyBytes.buffer);
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
}
