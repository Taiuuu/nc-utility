import {
  LicenseTokenClaimsSchema,
  LICENSE_TOKEN_AUDIENCE,
  LICENSE_TOKEN_ISSUER,
  type LicenseTokenClaims,
} from '../../../packages/shared/src/licensing/index.ts';
import { decodeBase64Url, decodeText, encodeBase64Url, encodeText } from './base64url.ts';

export class TokenError extends Error {
  constructor(message: string, code: 'TOKEN_INVALID' | 'TOKEN_EXPIRED' = 'TOKEN_INVALID') {
    super(message);
    this.name = 'TokenError';
    this.code = code;
  }

  readonly code: 'TOKEN_INVALID' | 'TOKEN_EXPIRED';
}

export async function importSigningPrivateKey(pkcs8B64: string): Promise<CryptoKey> {
  const binary = atob(pkcs8B64);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return await crypto.subtle.importKey(
    'pkcs8',
    bytes,
    { name: 'Ed25519', namedCurve: 'Ed25519' },
    true,
    ['sign'],
  );
}

export async function derivePublicVerifyKey(privateKey: CryptoKey): Promise<CryptoKey> {
  const jwk = await crypto.subtle.exportKey('jwk', privateKey);
  if (!jwk.x) throw new TokenError('private key has no public component');
  const publicJwk: JsonWebKey = {
    kty: 'OKP',
    crv: 'Ed25519',
    x: jwk.x,
    key_ops: ['verify'],
    ext: true,
  };
  return await crypto.subtle.importKey(
    'jwk',
    publicJwk,
    { name: 'Ed25519', namedCurve: 'Ed25519' },
    true,
    ['verify'],
  );
}

export async function signLicenseToken(args: {
  claims: LicenseTokenClaims;
  privateKey: CryptoKey;
  keyId: string;
}): Promise<string> {
  const claims = LicenseTokenClaimsSchema.parse(args.claims);
  const header = { alg: 'EdDSA', typ: 'JWT', kid: args.keyId };
  const headerPart = encodeBase64Url(JSON.stringify(header));
  const payloadPart = encodeBase64Url(JSON.stringify(claims));
  const signingInput = `${headerPart}.${payloadPart}`;
  const signature = await crypto.subtle.sign(
    { name: 'Ed25519' },
    args.privateKey,
    encodeText(signingInput).slice().buffer,
  );
  return `${signingInput}.${encodeBase64Url(new Uint8Array(signature))}`;
}

export async function verifyLicenseToken(
  token: string,
  options: {
    publicKeys: Record<string, CryptoKey>;
    nowSeconds: number;
    expectedFingerprint?: string;
    maxExpiredAgeSeconds?: number;
  },
): Promise<LicenseTokenClaims> {
  const maxExpiredAgeSeconds = options.maxExpiredAgeSeconds ?? 0;
  if (!Number.isSafeInteger(maxExpiredAgeSeconds) || maxExpiredAgeSeconds < 0) {
    throw new TokenError('invalid expiration grace');
  }
  const parts = token.split('.');
  if (parts.length !== 3) throw new TokenError('invalid compact token');
  const [headerPart, payloadPart, signaturePart] = parts;
  if (!headerPart || !payloadPart || !signaturePart) throw new TokenError('invalid compact token');

  let header: unknown;
  let payload: unknown;
  try {
    header = JSON.parse(decodeText(decodeBase64Url(headerPart)));
    payload = JSON.parse(decodeText(decodeBase64Url(payloadPart)));
  } catch {
    throw new TokenError('invalid token encoding');
  }

  if (
    typeof header !== 'object' ||
    header === null ||
    !('alg' in header) ||
    header.alg !== 'EdDSA' ||
    !('typ' in header) ||
    header.typ !== 'JWT' ||
    !('kid' in header) ||
    typeof header.kid !== 'string'
  ) {
    throw new TokenError('invalid token header');
  }
  if (Object.keys(header).length !== 3) throw new TokenError('invalid token header');

  const publicKey = options.publicKeys[header.kid];
  if (!publicKey) throw new TokenError('unknown signing key');

  let signature: Uint8Array;
  try {
    signature = decodeBase64Url(signaturePart);
  } catch {
    throw new TokenError('invalid token signature');
  }
  const verified = await crypto.subtle.verify(
    { name: 'Ed25519' },
    publicKey,
    signature.slice().buffer,
    encodeText(`${headerPart}.${payloadPart}`).slice().buffer,
  );
  if (!verified) throw new TokenError('invalid token signature');

  const parsed = LicenseTokenClaimsSchema.safeParse(payload);
  if (!parsed.success) throw new TokenError('invalid token claims');
  const claims = parsed.data;
  if (claims.iss !== LICENSE_TOKEN_ISSUER || claims.aud !== LICENSE_TOKEN_AUDIENCE) {
    throw new TokenError('invalid token issuer or audience');
  }
  if (claims.iat > options.nowSeconds + 60) throw new TokenError('token issued in the future');
  if (options.expectedFingerprint && claims.dev !== options.expectedFingerprint) {
    throw new TokenError('device fingerprint mismatch');
  }
  if (claims.exp <= options.nowSeconds && options.nowSeconds - claims.exp > maxExpiredAgeSeconds) {
    throw new TokenError('token expired', 'TOKEN_EXPIRED');
  }
  return claims;
}
