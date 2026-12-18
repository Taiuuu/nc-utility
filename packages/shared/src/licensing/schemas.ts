import { z } from 'zod';
import {
  FINGERPRINT_HASH_REGEX,
  DEVICE_NAME_MAX_LENGTH,
  OS_VERSION_MAX_LENGTH,
  APP_VERSION_MAX_LENGTH,
  LICENSE_TOKEN_AUDIENCE,
  LICENSE_TOKEN_ISSUER,
  LICENSE_TOKEN_VERSION,
} from './constants.ts';

export const FeatureCodeSchema = z.string().regex(/^[a-z0-9]+([._-][a-z0-9]+)*$/);

export const ActivateRequestSchema = z
  .object({
    licenseKey: z.string().min(1).max(64),
    fingerprintHash: z.string().regex(FINGERPRINT_HASH_REGEX),
    deviceName: z.string().max(DEVICE_NAME_MAX_LENGTH).optional(),
    osVersion: z.string().max(OS_VERSION_MAX_LENGTH).optional(),
    appVersion: z.string().max(APP_VERSION_MAX_LENGTH).optional(),
  })
  .strict();

export const RenewRequestSchema = z
  .object({
    token: z.string().min(1).max(16384),
    fingerprintHash: z.string().regex(FINGERPRINT_HASH_REGEX),
    appVersion: z.string().max(APP_VERSION_MAX_LENGTH).optional(),
  })
  .strict();

export const DeactivateRequestSchema = z
  .object({
    token: z.string().min(1).max(16384),
    fingerprintHash: z.string().regex(FINGERPRINT_HASH_REGEX),
  })
  .strict();

export const LicenseTokenClaimsSchema = z
  .object({
    iss: z.literal(LICENSE_TOKEN_ISSUER),
    aud: z.literal(LICENSE_TOKEN_AUDIENCE),
    sub: z.uuid(),
    jti: z.uuid(),
    iat: z.number().int(),
    exp: z.number().int(),
    dev: z.string().regex(FINGERPRINT_HASH_REGEX),
    plan: FeatureCodeSchema,
    features: z.array(FeatureCodeSchema),
    lexp: z.number().int().nullable(),
    v: z.literal(LICENSE_TOKEN_VERSION),
  })
  .strict();

export const LicenseGrantResponseSchema = z
  .object({
    token: z.string(),
    expiresAt: z.iso.datetime(),
    renewAfter: z.iso.datetime(),
    plan: z.object({ code: z.string(), name: z.string() }).strict(),
    features: z.array(z.string()),
    licenseExpiresAt: z.iso.datetime().nullable(),
  })
  .strict();

export const DeactivateResponseSchema = z
  .object({
    deactivated: z.boolean(),
  })
  .strict();

export type ActivateRequest = z.infer<typeof ActivateRequestSchema>;
export type RenewRequest = z.infer<typeof RenewRequestSchema>;
export type DeactivateRequest = z.infer<typeof DeactivateRequestSchema>;
export type LicenseTokenClaims = z.infer<typeof LicenseTokenClaimsSchema>;
export type LicenseGrantResponse = z.infer<typeof LicenseGrantResponseSchema>;
export type DeactivateResponse = z.infer<typeof DeactivateResponseSchema>;
