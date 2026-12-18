import { describe, expect, it } from 'vitest';
import { LICENSE_CURRENT_KEY_ID, LICENSE_KEY_ID_REGEX, LICENSE_PUBLIC_KEYS } from './index.ts';

describe('licensing public keys', () => {
  it('registers the current key id', () => {
    expect(Object.hasOwn(LICENSE_PUBLIC_KEYS, LICENSE_CURRENT_KEY_ID)).toBe(true);
  });

  it('stores Ed25519 SPKI keys as 44-byte DER values', () => {
    const expectedPrefix = [0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00];

    for (const encodedKey of Object.values(LICENSE_PUBLIC_KEYS)) {
      const decoded = Uint8Array.from(atob(encodedKey), (character) => character.charCodeAt(0));
      expect(decoded).toHaveLength(44);
      expect([...decoded.slice(0, expectedPrefix.length)]).toEqual(expectedPrefix);
    }
  });

  it('uses unique key ids in the supported format', () => {
    const keyIds = Object.keys(LICENSE_PUBLIC_KEYS);

    expect(new Set(keyIds).size).toBe(keyIds.length);
    expect(keyIds.every((keyId) => LICENSE_KEY_ID_REGEX.test(keyId))).toBe(true);
  });
});
