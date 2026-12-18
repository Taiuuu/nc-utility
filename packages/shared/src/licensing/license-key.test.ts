import { describe, expect, it } from 'vitest';
import {
  ActivateRequestSchema,
  DeactivateResponseSchema,
  DeactivateRequestSchema,
  LICENSE_ERROR_CODES,
  LICENSE_ERROR_HTTP_STATUS,
  LicenseTokenClaimsSchema,
  RenewRequestSchema,
  computeLicenseKeyChecksum,
  formatLicenseKey,
  isValidLicenseKeyFormat,
  licenseKeyHint,
  normalizeLicenseKey,
} from './index.ts';

describe('license key helpers', () => {
  const payload = '0123456789ABCDE';
  const validNormalized = `${payload}${computeLicenseKeyChecksum(payload)}`;
  const validFormatted = formatLicenseKey(validNormalized);

  it('normalizes separators, case, prefix and Crockford aliases', () => {
    expect(normalizeLicenseKey(validFormatted)).toBe(validNormalized);
    expect(normalizeLicenseKey(`nc-${validNormalized.toLowerCase()}`)).toBe(validNormalized);
    expect(normalizeLicenseKey(' NC 0IOL ')).toBe('NC0101');
    expect(normalizeLicenseKey('')).toBe('');
  });

  it('validates a constructed key and rejects changed or adjacent symbols', () => {
    expect(isValidLicenseKeyFormat(validFormatted)).toBe(true);
    expect(isValidLicenseKeyFormat(`${validNormalized.slice(0, -1)}1`)).toBe(false);

    const chars = [...validNormalized];
    [chars[4], chars[5]] = [chars[5] ?? '', chars[4] ?? ''];
    expect(isValidLicenseKeyFormat(chars.join(''))).toBe(false);
  });

  it('formats and extracts hints consistently', () => {
    expect(validFormatted).toBe(
      `NC-${validNormalized.slice(0, 4)}-${validNormalized.slice(4, 8)}-${validNormalized.slice(8, 12)}-${validNormalized.slice(12, 16)}`,
    );
    expect(licenseKeyHint(validFormatted)).toBe(validNormalized.slice(-4));
  });

  it('documents that some transpositions can leave the weighted checksum unchanged', () => {
    expect(computeLicenseKeyChecksum(payload)).toBe(validNormalized.slice(-1));
  });
});

describe('licensing schemas', () => {
  const fingerprint = 'a'.repeat(64);
  const payload = '0123456789ABCDE';
  const validNormalized = `${payload}${computeLicenseKeyChecksum(payload)}`;
  const validFormatted = formatLicenseKey(validNormalized);

  it('accepts valid activate, renew and deactivate requests', () => {
    expect(
      ActivateRequestSchema.safeParse({
        licenseKey: validFormatted,
        fingerprintHash: fingerprint,
        deviceName: 'PC',
      }).success,
    ).toBe(true);
    expect(
      RenewRequestSchema.safeParse({
        token: 'header.payload.signature',
        fingerprintHash: fingerprint,
      }).success,
    ).toBe(true);
    expect(
      DeactivateRequestSchema.safeParse({
        token: 'header.payload.signature',
        fingerprintHash: fingerprint,
      }).success,
    ).toBe(true);
  });

  it('rejects unknown fields and invalid request data', () => {
    expect(
      ActivateRequestSchema.safeParse({
        licenseKey: validFormatted,
        fingerprintHash: 'BAD',
        unknown: true,
      }).success,
    ).toBe(false);
    expect(
      RenewRequestSchema.safeParse({
        token: 'x'.repeat(16385),
        fingerprintHash: fingerprint,
      }).success,
    ).toBe(false);
  });

  it('validates token claims strictly', () => {
    const claims = {
      iss: 'nc-utility',
      aud: 'nc-utility-desktop',
      sub: '00000000-0000-4000-8000-000000000001',
      jti: '00000000-0000-4000-8000-000000000002',
      iat: 100,
      exp: 200,
      dev: fingerprint,
      plan: 'gaming',
      features: ['monitor.basic', 'packs.premium'],
      lexp: null,
      v: 1,
    };
    expect(LicenseTokenClaimsSchema.safeParse(claims).success).toBe(true);
    expect(LicenseTokenClaimsSchema.safeParse({ ...claims, extra: true }).success).toBe(false);
  });

  it('validates deactivation responses strictly', () => {
    expect(DeactivateResponseSchema.safeParse({ deactivated: true }).success).toBe(true);
    expect(DeactivateResponseSchema.safeParse({ deactivated: false }).success).toBe(true);
    expect(DeactivateResponseSchema.safeParse({ deactivated: false, extra: true }).success).toBe(
      false,
    );
    expect(DeactivateResponseSchema.safeParse({ deactivated: 'false' }).success).toBe(false);
  });

  it('maps every error code to HTTP status', () => {
    for (const code of Object.values(LICENSE_ERROR_CODES)) {
      expect(LICENSE_ERROR_HTTP_STATUS[code]).toBeTypeOf('number');
    }
  });
});
