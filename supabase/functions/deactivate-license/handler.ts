import {
  DeactivateRequestSchema,
  DeactivateResponseSchema,
  LICENSE_ERROR_CODES,
  type DeactivateRequest,
} from '../../../packages/shared/src/licensing/index.ts';
import { z } from 'zod';
import { loadLicensingConfig } from '../_shared/env.ts';
import { errorResponse, jsonResponse, parseBody, readJsonBody } from '../_shared/http.ts';
import { verifyDeviceToken } from '../_shared/license-session.ts';

const DeactivateRpcResultSchema = z.union([
  z
    .object({
      result: z.literal('ok'),
      deactivated: z.boolean(),
    })
    .strict(),
  z
    .object({
      result: z.literal('invalid_license'),
    })
    .strict(),
  z
    .object({
      result: z.literal('too_many_deactivations'),
    })
    .strict(),
]);

type DeactivateRpcResult = z.infer<typeof DeactivateRpcResultSchema>;

export interface DeactivateLicenseRpcArgs {
  p_license_id: string;
  p_fingerprint_hash: string;
}

export interface DeactivateLicenseDependencies {
  getEnv: (name: string) => string | undefined;
  deactivateLicense: (args: DeactivateLicenseRpcArgs) => PromiseLike<unknown>;
  nowSeconds: () => number;
  publicKeys?: Readonly<Record<string, string>>;
  log?: (entry: Record<string, string>) => void;
}

function structuredLog(
  dependencies: DeactivateLicenseDependencies,
  result: string,
  licenseId?: string,
): void {
  const entry: Record<string, string> = { event: 'deactivate_license', result };
  if (licenseId) entry.licenseId = licenseId;
  (dependencies.log ?? ((value) => console.log(JSON.stringify(value))))(entry);
}

function isRpcEnvelope(value: unknown): value is { data: unknown; error: unknown } {
  return typeof value === 'object' && value !== null && 'data' in value && 'error' in value;
}

function internalError(dependencies: DeactivateLicenseDependencies): Response {
  structuredLog(dependencies, 'internal');
  return errorResponse(LICENSE_ERROR_CODES.INTERNAL);
}

export function createDeactivateLicenseHandler(
  dependencies: DeactivateLicenseDependencies,
): (request: Request) => Promise<Response> {
  return async (request: Request) => {
    const body = await readJsonBody(request, { method: 'POST', maxBytes: 4096 });
    if (!body.ok) return body.response;

    const parsedRequest = parseBody<DeactivateRequest>(DeactivateRequestSchema, body.data);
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
      rpcResponse = await dependencies.deactivateLicense({
        p_license_id: verification.claims.sub,
        p_fingerprint_hash: input.fingerprintHash,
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

    const parsedResult = DeactivateRpcResultSchema.safeParse(rpcResponse.data);
    if (!parsedResult.success) return internalError(dependencies);
    const result: DeactivateRpcResult = parsedResult.data;
    if (result.result === 'invalid_license') {
      return errorResponse(LICENSE_ERROR_CODES.TOKEN_INVALID);
    }
    if (result.result === 'too_many_deactivations') {
      return errorResponse(
        LICENSE_ERROR_CODES.RATE_LIMITED,
        'Se alcanzó el límite de desactivaciones. Probá más tarde.',
      );
    }

    try {
      const responseBody = DeactivateResponseSchema.parse({
        deactivated: result.deactivated,
      });
      structuredLog(dependencies, 'ok', verification.claims.sub);
      return jsonResponse(200, responseBody);
    } catch {
      return internalError(dependencies);
    }
  };
}
