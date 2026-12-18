import {
  FeatureCodeSchema,
  LICENSE_ERROR_CODES,
  LICENSE_TOKEN_AUDIENCE,
  LICENSE_TOKEN_ISSUER,
  LICENSE_TOKEN_RENEW_AFTER_SECONDS,
  LICENSE_TOKEN_TTL_SECONDS,
  LICENSE_TOKEN_VERSION,
  LicenseGrantResponseSchema,
  RenewRequestSchema,
  type RenewRequest,
  type LicenseTokenClaims,
} from '../../../packages/shared/src/licensing/index.ts';
import { z } from 'zod';
import { loadLicensingConfig } from '../_shared/env.ts';
import {
  cleanOptional,
  errorResponse,
  jsonResponse,
  parseBody,
  readJsonBody,
} from '../_shared/http.ts';
import { verifyDeviceToken } from '../_shared/license-session.ts';
import { importSigningPrivateKey, signLicenseToken } from '../_shared/token.ts';

const RenewRpcResultSchema = z.union([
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
    })
    .strict(),
  z
    .object({
      result: z.enum([
        'invalid_license',
        'revoked',
        'suspended',
        'expired',
        'device_not_found',
        'device_revoked',
      ]),
    })
    .strict(),
]);

type RenewRpcResult = z.infer<typeof RenewRpcResultSchema>;

export interface RenewLicenseRpcArgs {
  p_license_id: string;
  p_fingerprint_hash: string;
  p_app_version: string | null;
}

export interface RenewLicenseDependencies {
  getEnv: (name: string) => string | undefined;
  renewLicense: (args: RenewLicenseRpcArgs) => PromiseLike<unknown>;
  nowSeconds: () => number;
  randomUUID: () => string;
  publicKeys?: Readonly<Record<string, string>>;
  log?: (entry: Record<string, string>) => void;
}

const RPC_ERROR_CODES = {
  invalid_license: LICENSE_ERROR_CODES.TOKEN_INVALID,
  revoked: LICENSE_ERROR_CODES.LICENSE_REVOKED,
  suspended: LICENSE_ERROR_CODES.LICENSE_SUSPENDED,
  expired: LICENSE_ERROR_CODES.LICENSE_EXPIRED,
  device_not_found: LICENSE_ERROR_CODES.DEVICE_NOT_ACTIVATED,
  device_revoked: LICENSE_ERROR_CODES.DEVICE_REVOKED,
} as const;

function structuredLog(
  dependencies: RenewLicenseDependencies,
  result: string,
  licenseId?: string,
): void {
  const entry: Record<string, string> = { event: 'renew_license', result };
  if (licenseId) entry.licenseId = licenseId;
  (dependencies.log ?? ((value) => console.log(JSON.stringify(value))))(entry);
}

function asIsoTimestamp(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toISOString();
}

function isRpcEnvelope(value: unknown): value is { data: unknown; error: unknown } {
  return typeof value === 'object' && value !== null && 'data' in value && 'error' in value;
}

function internalError(dependencies: RenewLicenseDependencies): Response {
  structuredLog(dependencies, 'internal');
  return errorResponse(LICENSE_ERROR_CODES.INTERNAL);
}

export function createRenewLicenseHandler(
  dependencies: RenewLicenseDependencies,
): (request: Request) => Promise<Response> {
  return async (request: Request) => {
    const body = await readJsonBody(request, { method: 'POST', maxBytes: 4096 });
    if (!body.ok) return body.response;

    const parsedRequest = parseBody<RenewRequest>(RenewRequestSchema, body.data);
    if (!parsedRequest.ok) return parsedRequest.response;
    const input = parsedRequest.data;

    let config;
    try {
      config = loadLicensingConfig(dependencies.getEnv);
    } catch {
      return internalError(dependencies);
    }

    let nowSeconds: number;
    try {
      nowSeconds = dependencies.nowSeconds();
      if (!Number.isSafeInteger(nowSeconds)) throw new Error('Invalid clock');
    } catch {
      return internalError(dependencies);
    }

    let verification;
    try {
      verification = await verifyDeviceToken({
        token: input.token,
        fingerprintHash: input.fingerprintHash,
        nowSeconds,
        config: {
          ...config,
          publicKeys: dependencies.publicKeys,
        },
      });
    } catch {
      return internalError(dependencies);
    }
    if (!verification.ok) return errorResponse(verification.code);

    let rpcResponse: unknown;
    try {
      rpcResponse = await dependencies.renewLicense({
        p_license_id: verification.claims.sub,
        p_fingerprint_hash: input.fingerprintHash,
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

    const parsedResult = RenewRpcResultSchema.safeParse(rpcResponse.data);
    if (!parsedResult.success) return internalError(dependencies);
    const result: RenewRpcResult = parsedResult.data;
    if (result.result !== 'ok') {
      return errorResponse(RPC_ERROR_CODES[result.result]);
    }

    try {
      const licenseExpiresAt =
        result.license.expires_at === null
          ? null
          : Math.floor(Date.parse(result.license.expires_at) / 1000);
      if (licenseExpiresAt !== null && !Number.isSafeInteger(licenseExpiresAt)) {
        throw new Error('Invalid license expiration');
      }

      const expiresAtSeconds =
        licenseExpiresAt === null
          ? nowSeconds + LICENSE_TOKEN_TTL_SECONDS
          : Math.min(nowSeconds + LICENSE_TOKEN_TTL_SECONDS, licenseExpiresAt);
      const renewAfterSeconds = Math.min(
        nowSeconds + LICENSE_TOKEN_RENEW_AFTER_SECONDS,
        expiresAtSeconds,
      );
      if (expiresAtSeconds <= nowSeconds) throw new Error('Invalid token expiration');

      const claims: LicenseTokenClaims = {
        iss: LICENSE_TOKEN_ISSUER,
        aud: LICENSE_TOKEN_AUDIENCE,
        sub: result.license.id,
        jti: dependencies.randomUUID(),
        iat: nowSeconds,
        exp: expiresAtSeconds,
        dev: input.fingerprintHash,
        plan: result.license.plan_code,
        features: result.license.features,
        lexp: licenseExpiresAt,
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
          licenseExpiresAt === null ? null : new Date(licenseExpiresAt * 1000).toISOString(),
      });
      structuredLog(dependencies, 'ok', result.license.id);
      return jsonResponse(200, responseBody);
    } catch {
      return internalError(dependencies);
    }
  };
}
