import {
  LICENSE_TOKEN_AUDIENCE,
  LICENSE_TOKEN_ISSUER,
  LICENSE_TOKEN_VERSION,
  type LicenseTokenClaims,
} from '../../../packages/shared/src/licensing/index.ts';
import { loadLicensingConfig } from './env.ts';
import {
  derivePublicVerifyKey,
  importSigningPrivateKey,
  signLicenseToken,
  verifyLicenseToken,
} from './token.ts';

type HealthCheck = 'config' | 'signing' | 'public_key';

type HealthResult =
  | {
      status: 200;
      body: { ok: true; contracts: string; kid: string };
    }
  | {
      status: 503;
      body: { ok: false; contracts: string; check: HealthCheck };
    };

export interface LicensingHealthDependencies {
  getEnv: (name: string) => string | undefined;
  nowSeconds: () => number;
  publicKeys: Readonly<Record<string, string>>;
}

function failed(check: HealthCheck): HealthResult {
  console.error(`[license-health] ${check} check failed`);
  return {
    status: 503,
    body: { ok: false, contracts: String(LICENSE_TOKEN_VERSION), check },
  };
}

function toBase64(bytes: ArrayBuffer): string {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export async function checkLicensingHealth(
  dependencies: LicensingHealthDependencies,
): Promise<HealthResult> {
  let config;
  try {
    config = loadLicensingConfig(dependencies.getEnv);
  } catch {
    return failed('config');
  }

  let publicKey: CryptoKey;
  try {
    const nowSeconds = dependencies.nowSeconds();
    if (!Number.isSafeInteger(nowSeconds)) throw new Error('invalid clock');

    const privateKey = await importSigningPrivateKey(config.signingPrivateKeyB64);
    const claims: LicenseTokenClaims = {
      iss: LICENSE_TOKEN_ISSUER,
      aud: LICENSE_TOKEN_AUDIENCE,
      sub: '00000000-0000-4000-8000-000000000001',
      jti: '00000000-0000-4000-8000-000000000002',
      iat: nowSeconds,
      exp: nowSeconds + 10,
      dev: 'a'.repeat(64),
      plan: 'health-check',
      features: [],
      lexp: null,
      v: LICENSE_TOKEN_VERSION,
    };
    const token = await signLicenseToken({ claims, privateKey, keyId: config.keyId });
    publicKey = await derivePublicVerifyKey(privateKey);
    await verifyLicenseToken(token, {
      publicKeys: { [config.keyId]: publicKey },
      nowSeconds,
    });
  } catch {
    return failed('signing');
  }

  try {
    if (!Object.prototype.hasOwnProperty.call(dependencies.publicKeys, config.keyId)) {
      return failed('public_key');
    }
    const registeredKey = dependencies.publicKeys[config.keyId];
    const derivedSpki = toBase64(await crypto.subtle.exportKey('spki', publicKey));
    if (derivedSpki !== registeredKey) return failed('public_key');
  } catch {
    return failed('public_key');
  }

  try {
    const pepperBytes = new Uint8Array(config.pepper.length);
    pepperBytes.set(config.pepper);
    const hmacKey = await crypto.subtle.importKey(
      'raw',
      pepperBytes.buffer,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    await crypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode('license-health-probe'));
  } catch {
    return failed('config');
  }

  return {
    status: 200,
    body: { ok: true, contracts: String(LICENSE_TOKEN_VERSION), kid: config.keyId },
  };
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export function createLicenseHealthHandler(
  dependencies: LicensingHealthDependencies,
): (request: Request) => Promise<Response> {
  return async (request: Request) => {
    if (request.method !== 'GET') {
      return jsonResponse(
        {
          error: {
            code: 'METHOD_NOT_ALLOWED',
            message: 'Método no permitido.',
          },
        },
        405,
      );
    }

    const result = await checkLicensingHealth(dependencies);
    return jsonResponse(result.body, result.status);
  };
}
