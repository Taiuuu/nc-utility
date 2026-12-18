import {
  LICENSE_TOKEN_AUDIENCE,
  LICENSE_TOKEN_ISSUER,
  type LicenseTokenClaims,
} from '../../../packages/shared/src/licensing/index.ts';
import {
  derivePublicVerifyKey,
  signLicenseToken,
  TokenError,
  verifyLicenseToken,
  importSigningPrivateKey,
} from './token.ts';
import { encodeBase64Url } from './base64url.ts';

async function createPair() {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519', namedCurve: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  if (!pair.privateKey || !pair.publicKey) throw new Error('keypair generation failed');
  return pair;
}

function claims(overrides: Partial<LicenseTokenClaims> = {}): LicenseTokenClaims {
  return {
    iss: LICENSE_TOKEN_ISSUER,
    aud: LICENSE_TOKEN_AUDIENCE,
    sub: '00000000-0000-4000-8000-000000000001',
    jti: '00000000-0000-4000-8000-000000000002',
    iat: 1000,
    exp: 2000,
    dev: 'a'.repeat(64),
    plan: 'gaming',
    features: ['monitor.basic', 'packs.premium'],
    lexp: null,
    v: 1,
    ...overrides,
  };
}

async function expectRejected(action: Promise<unknown>, name: string) {
  try {
    await action;
    throw new Error(`${name}: token accepted`);
  } catch (error) {
    if (error instanceof Error && error.message === `${name}: token accepted`) throw error;
  }
}

Deno.test('Ed25519 token round trip and public derivation', async () => {
  const pair = await createPair();
  const privateB64 = encodeBase64Url(
    new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey)),
  );
  const imported = await importSigningPrivateKey(
    btoa(
      String.fromCharCode(
        ...new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey)),
      ),
    ),
  );
  const publicKey = await derivePublicVerifyKey(imported);
  const token = await signLicenseToken({
    claims: claims(),
    privateKey: imported,
    keyId: 'lic-test',
  });
  const parsed = await verifyLicenseToken(token, {
    publicKeys: { 'lic-test': publicKey },
    nowSeconds: 1500,
  });
  if (parsed.sub !== claims().sub) throw new Error('claims mismatch');
  if (privateB64.length === 0) throw new Error('private export failed');
});

Deno.test('altered token, alg none, unknown kid, expiry and iat are rejected', async () => {
  const pair = await createPair();
  const privateB64 = btoa(
    String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))),
  );
  const privateKey = await importSigningPrivateKey(privateB64);
  const publicKey = await derivePublicVerifyKey(privateKey);
  const token = await signLicenseToken({ claims: claims(), privateKey, keyId: 'lic-test' });
  await expectRejected(
    verifyLicenseToken(`${token}x`, {
      publicKeys: { 'lic-test': publicKey },
      nowSeconds: 1500,
    }),
    'altered signature',
  );

  const [header, payload, signature] = token.split('.');
  const noneHeader = encodeBase64Url(JSON.stringify({ alg: 'none', typ: 'JWT', kid: 'lic-test' }));
  await expectRejected(
    verifyLicenseToken(`${noneHeader}.${payload}.${signature}`, {
      publicKeys: { 'lic-test': publicKey },
      nowSeconds: 1500,
    }),
    'alg none',
  );

  await expectRejected(
    verifyLicenseToken(token, {
      publicKeys: { other: publicKey },
      nowSeconds: 1500,
    }),
    'unknown kid',
  );

  await expectRejected(
    verifyLicenseToken(token, {
      publicKeys: { 'lic-test': publicKey },
      nowSeconds: 2001,
    }),
    'expired',
  );

  const futureToken = await signLicenseToken({
    claims: claims({ iat: 1600 }),
    privateKey,
    keyId: 'lic-test',
  });
  await expectRejected(
    verifyLicenseToken(futureToken, {
      publicKeys: { 'lic-test': publicKey },
      nowSeconds: 1500,
    }),
    'future iat',
  );
  if (!header || !payload || !signature) throw new Error('unexpected compact token');
});

Deno.test('expiration grace accepts only signed tokens within the inclusive window', async () => {
  const pair = await createPair();
  const privateKey = await importSigningPrivateKey(
    btoa(
      String.fromCharCode(
        ...new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey)),
      ),
    ),
  );
  const publicKey = await derivePublicVerifyKey(privateKey);
  const expired = await signLicenseToken({
    claims: claims({ exp: 1000 }),
    privateKey,
    keyId: 'lic-test',
  });
  const options = {
    publicKeys: { 'lic-test': publicKey },
    nowSeconds: 1000 + 300,
    maxExpiredAgeSeconds: 300,
  };
  await verifyLicenseToken(expired, options);

  let outsideGrace: unknown;
  try {
    await verifyLicenseToken(expired, { ...options, nowSeconds: 1301 });
  } catch (error) {
    outsideGrace = error;
  }
  if (!(outsideGrace instanceof TokenError) || outsideGrace.code !== 'TOKEN_EXPIRED') {
    throw new Error('expired token outside grace did not return TOKEN_EXPIRED');
  }

  const [header, payload, signature] = expired.split('.');
  if (!header || !payload || !signature) throw new Error('unexpected compact token');
  const altered = `${header}.${payload}.${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`;
  let invalidSignature: unknown;
  try {
    await verifyLicenseToken(altered, options);
  } catch (error) {
    invalidSignature = error;
  }
  if (!(invalidSignature instanceof TokenError) || invalidSignature.code !== 'TOKEN_INVALID') {
    throw new Error('invalid signature within grace was not rejected first');
  }

  let defaultExpired: unknown;
  try {
    await verifyLicenseToken(expired, { publicKeys: options.publicKeys, nowSeconds: 1001 });
  } catch (error) {
    defaultExpired = error;
  }
  if (!(defaultExpired instanceof TokenError) || defaultExpired.code !== 'TOKEN_EXPIRED') {
    throw new Error('default verification accepted an expired token');
  }
});

Deno.test('issuer audience and fingerprint mismatches are rejected', async () => {
  const pair = await createPair();
  const privateB64 = btoa(
    String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))),
  );
  const privateKey = await importSigningPrivateKey(privateB64);
  const publicKey = await derivePublicVerifyKey(privateKey);

  const badIssPayload = encodeBase64Url(JSON.stringify({ ...claims(), iss: 'other' }));
  const badIssHeader = encodeBase64Url(
    JSON.stringify({ alg: 'EdDSA', typ: 'JWT', kid: 'lic-test' }),
  );
  const badIssInput = `${badIssHeader}.${badIssPayload}`;
  const badIssSignature = await crypto.subtle.sign(
    { name: 'Ed25519' },
    privateKey,
    new TextEncoder().encode(badIssInput),
  );
  const badIss = `${badIssInput}.${encodeBase64Url(new Uint8Array(badIssSignature))}`;
  await expectRejected(
    verifyLicenseToken(badIss, {
      publicKeys: { 'lic-test': publicKey },
      nowSeconds: 1500,
    }),
    'issuer',
  );

  const badAudPayload = encodeBase64Url(JSON.stringify({ ...claims(), aud: 'other' }));
  const badAudInput = `${badIssHeader}.${badAudPayload}`;
  const badAudSignature = await crypto.subtle.sign(
    { name: 'Ed25519' },
    privateKey,
    new TextEncoder().encode(badAudInput),
  );
  const badAud = `${badAudInput}.${encodeBase64Url(new Uint8Array(badAudSignature))}`;
  await expectRejected(
    verifyLicenseToken(badAud, {
      publicKeys: { 'lic-test': publicKey },
      nowSeconds: 1500,
    }),
    'audience',
  );

  const token = await signLicenseToken({ claims: claims(), privateKey, keyId: 'lic-test' });
  await expectRejected(
    verifyLicenseToken(token, {
      publicKeys: { 'lic-test': publicKey },
      nowSeconds: 1500,
      expectedFingerprint: 'b'.repeat(64),
    }),
    'fingerprint',
  );
});

Deno.test('public key from another pair does not verify', async () => {
  const first = await createPair();
  const second = await createPair();
  const firstB64 = btoa(
    String.fromCharCode(
      ...new Uint8Array(await crypto.subtle.exportKey('pkcs8', first.privateKey)),
    ),
  );
  const secondB64 = btoa(
    String.fromCharCode(
      ...new Uint8Array(await crypto.subtle.exportKey('pkcs8', second.privateKey)),
    ),
  );
  const firstPrivate = await importSigningPrivateKey(firstB64);
  const secondPrivate = await importSigningPrivateKey(secondB64);
  const firstPublic = await derivePublicVerifyKey(firstPrivate);
  const secondPublic = await derivePublicVerifyKey(secondPrivate);
  const token = await signLicenseToken({
    claims: claims(),
    privateKey: firstPrivate,
    keyId: 'lic-test',
  });
  await expectRejected(
    verifyLicenseToken(token, {
      publicKeys: { 'lic-test': secondPublic },
      nowSeconds: 1500,
    }),
    'other public key',
  );
  if (!firstPublic) throw new Error('public key derivation failed');
});
