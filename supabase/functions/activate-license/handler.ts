import {
  ActivateRequestSchema,
  LICENSE_ERROR_CODES,
  LICENSE_TOKEN_AUDIENCE,
  LICENSE_TOKEN_ISSUER,
  LICENSE_TOKEN_RENEW_AFTER_SECONDS,
  LICENSE_TOKEN_TTL_SECONDS,
  LICENSE_TOKEN_VERSION,
  LicenseGrantResponseSchema,
  isValidLicenseKeyFormat,
  type LicenseTokenClaims,
} from '../../../packages/shared/src/licensing/index.ts';
import { errorResponse, jsonResponse, parseBody, readJsonBody } from '../_shared/http.ts';
import { loadLicensingConfig } from '../_shared/env.ts';
import { hashLicenseKey } from '../_shared/license-key.ts';
import { importSigningPrivateKey, signLicenseToken } from '../_shared/token.ts';
import { z } from 'zod';

const FeatureCodeSchema = z.string().regex(/^[a-z0-9]+([._-][a-z0-9]+)*$/);
const RpcResultSchema = z.union([
  z
    .object({
      result: z.literal('ok'),
      license: z
        .object({
          id: z.uuid(),
          plan_code: FeatureCodeSchema,
          plan_name: z.string(),
          features: z.array(FeatureCodeSchema),
          expires_at: z.iso.datetime({ offset: true }).nullable(),
        })
        .strict(),
      device_id: z.uuid(),
      new_device: z.boolean(),
    })
    .strict(),
  z
    .object({
      result: z.enum([
        'invalid_key',
        'revoked',
        'suspended',
        'expired',
        'device_revoked',
        'device_limit',
      ]),
    })
    .strict(),
]);

type RpcResult = z.infer<typeof RpcResultSchema>;

export interface ActivateLicenseRpcArgs {
  p_key_hash: string;
  p_fingerprint_hash: string;
  p_device_name: string | null;
  p_os_version: string | null;
  p_app_version: string | null;
}

export interface ActivateLicenseDependencies {
  getEnv: (name: string) => string | undefined;
  activateLicense: (args: ActivateLicenseRpcArgs) => PromiseLike<unknown>;
  nowSeconds: () => number;
  randomUUID: () => string;
  publicKeys: Readonly<Record<string, string>>;
  log?: (entry: Record<string, string>) => void;
}

const RPC_ERROR_CODES = {
  invalid_key: LICENSE_ERROR_CODES.INVALID_KEY,
  revoked: LICENSE_ERROR_CODES.LICENSE_REVOKED,
  suspended: LICENSE_ERROR_CODES.LICENSE_SUSPENDED,
  expired: LICENSE_ERROR_CODES.LICENSE_EXPIRED,
  device_revoked: LICENSE_ERROR_CODES.DEVICE_REVOKED,
  device_limit: LICENSE_ERROR_CODES.DEVICE_LIMIT_REACHED,
} as const;

function structuredLog(
  dependencies: ActivateLicenseDependencies,
  result: string,
  licenseId?: string,
): void {
  const entry: Record<string, string> = { event: 'activate_license', result };
  if (licenseId) entry.licenseId = licenseId;
  (dependencies.log ?? ((value) => console.log(JSON.stringify(value))))(entry);
}

function cleanOptional(value: string | undefined, maxLength: number): string | null {
  if (value === undefined) return null;
  const cleaned = [...value]
    .filter((character) => {
      const codePoint = character.codePointAt(0) ?? 0;
      return !(codePoint <= 31 || (codePoint >= 127 && codePoint <= 159));
    })
    .join('')
    .trim()
    .slice(0, maxLength);
  return cleaned.length > 0 ? cleaned : null;
}

function asIsoTimestamp(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toISOString();
}

function isRpcEnvelope(value: unknown): value is { data: unknown; error: unknown } {
  return typeof value === 'object' && value !== null && 'data' in value && 'error' in value;
}

function internalError(dependencies: ActivateLicenseDependencies): Response {
  structuredLog(dependencies, 'internal');
  return errorResponse(LICENSE_ERROR_CODES.INTERNAL);
}

export function createActivateLicenseHandler(
  dependencies: ActivateLicenseDependencies,
): (request: Request) => Promise<Response> {
  return async (request: Request) => {
    const body = await readJsonBody(request, { method: 'POST', maxBytes: 4096 });
    if (!body.ok) return body.response;

    const parsedRequest = parseBody(ActivateRequestSchema, body.data);
    if (!parsedRequest.ok) return parsedRequest.response;
    const input = parsedRequest.data;

    if (!isValidLicenseKeyFormat(input.licenseKey)) {
      structuredLog(dependencies, 'invalid_key');
      return errorResponse(LICENSE_ERROR_CODES.INVALID_KEY);
    }

    let config;
    try {
      config = loadLicensingConfig(dependencies.getEnv);
    } catch {
      return internalError(dependencies);
    }

    let keyHash: string;
    try {
      keyHash = await hashLicenseKey(config.pepper, input.licenseKey);
    } catch {
      return internalError(dependencies);
    }

    let rpcResponse: unknown;
    try {
      rpcResponse = await dependencies.activateLicense({
        p_key_hash: keyHash,
        p_fingerprint_hash: input.fingerprintHash,
        p_device_name: cleanOptional(input.deviceName, 120),
        p_os_version: cleanOptional(input.osVersion, 120),
        p_app_version: cleanOptional(input.appVersion, 40),
      });
    } catch {
      return internalError(dependencies);
    }
    if (
      !isRpcEnvelope(rpcResponse) ||
      (rpcResponse.error !== null && rpcResponse.error !== undefined)
    ) {
      return internalError(dependencies);
    }

    const parsedResult = RpcResultSchema.safeParse(rpcResponse.data);
    if (!parsedResult.success) return internalError(dependencies);
    const result: RpcResult = parsedResult.data;

    if (result.result !== 'ok') {
      const code = RPC_ERROR_CODES[result.result];
      structuredLog(dependencies, result.result);
      return errorResponse(code);
    }

    try {
      const issuedAt = dependencies.nowSeconds();
      if (!Number.isSafeInteger(issuedAt)) throw new Error('Invalid clock');
      const licenseExpiresAt = result.license.expires_at;
      const licenseExpirySeconds =
        licenseExpiresAt === null ? null : Math.floor(Date.parse(licenseExpiresAt) / 1000);
      if (licenseExpirySeconds !== null && !Number.isSafeInteger(licenseExpirySeconds)) {
        throw new Error('Invalid license expiration');
      }

      const expiresAtSeconds =
        licenseExpirySeconds === null
          ? issuedAt + LICENSE_TOKEN_TTL_SECONDS
          : Math.min(issuedAt + LICENSE_TOKEN_TTL_SECONDS, licenseExpirySeconds);
      const renewAfterSeconds = Math.min(
        issuedAt + LICENSE_TOKEN_RENEW_AFTER_SECONDS,
        expiresAtSeconds,
      );
      if (expiresAtSeconds <= issuedAt) throw new Error('Invalid token expiration');

      const claims: LicenseTokenClaims = {
        iss: LICENSE_TOKEN_ISSUER,
        aud: LICENSE_TOKEN_AUDIENCE,
        sub: result.license.id,
        jti: dependencies.randomUUID(),
        iat: issuedAt,
        exp: expiresAtSeconds,
        dev: input.fingerprintHash,
        plan: result.license.plan_code,
        features: result.license.features,
        lexp: licenseExpirySeconds,
        v: LICENSE_TOKEN_VERSION,
      };
      const privateKey = await importSigningPrivateKey(config.signingPrivateKeyB64);
      const token = await signLicenseToken({
        claims,
        privateKey,
        keyId: config.keyId,
      });
      const responseBody = LicenseGrantResponseSchema.parse({
        token,
        expiresAt: asIsoTimestamp(expiresAtSeconds),
        renewAfter: asIsoTimestamp(renewAfterSeconds),
        plan: { code: result.license.plan_code, name: result.license.plan_name },
        features: result.license.features,
        licenseExpiresAt:
          licenseExpirySeconds === null
            ? null
            : new Date(licenseExpirySeconds * 1000).toISOString(),
      });
      structuredLog(dependencies, 'ok', result.license.id);
      return jsonResponse(200, responseBody);
    } catch {
      return internalError(dependencies);
    }
  };
}
