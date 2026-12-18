import {
  LICENSE_TOKEN_TTL_SECONDS,
  LicenseGrantResponseSchema,
} from '../../../packages/shared/src/licensing/index.ts';
import {
  alteredSignature,
  createSignedTestToken,
  createSigningFixture,
  jsonRequest,
  readJson,
  TEST_DEVICE_ID,
  TEST_FEATURES,
  TEST_FINGERPRINT,
  TEST_KEY_ID,
  TEST_LICENSE_ID,
  TEST_NOW,
  testClaims,
} from '../_shared/license-test-utils.ts';
import { verifyLicenseToken } from '../_shared/token.ts';
import { createRenewLicenseHandler, type RenewLicenseRpcArgs } from './handler.ts';

function successRpcResult(expiresAt: string | null = null) {
  return {
    result: 'ok',
    license: {
      id: TEST_LICENSE_ID,
      plan_code: 'gaming',
      plan_name: 'Gaming actual',
      features: TEST_FEATURES,
      expires_at: expiresAt,
    },
    device_id: TEST_DEVICE_ID,
  };
}

async function createHarness(rpc: (args: RenewLicenseRpcArgs) => Promise<unknown>) {
  const fixture = await createSigningFixture();
  const logs: string[] = [];
  const calls: RenewLicenseRpcArgs[] = [];
  const handler = createRenewLicenseHandler({
    getEnv: fixture.getEnv,
    renewLicense: async (args) => {
      calls.push(args);
      return await rpc(args);
    },
    nowSeconds: () => TEST_NOW,
    randomUUID: () => crypto.randomUUID(),
    publicKeys: fixture.publicKeys,
    log: (entry) => logs.push(JSON.stringify(entry)),
  });
  return { ...fixture, handler, logs, calls };
}

Deno.test(
  'renew request validation rejects method, media type, size, JSON and unknown fields',
  async () => {
    const { handler, calls } = await createHarness(async () => ({
      data: { result: 'invalid_license' },
      error: null,
    }));
    const valid = { token: 'token', fingerprintHash: TEST_FINGERPRINT };
    const cases: Array<[Request, number]> = [
      [jsonRequest(valid, { method: 'GET' }), 405],
      [jsonRequest(valid, { contentType: 'text/plain' }), 400],
      [jsonRequest('x'.repeat(4097)), 413],
      [jsonRequest('{bad json'), 400],
      [jsonRequest({ ...valid, extra: true }), 400],
      [jsonRequest({ ...valid, fingerprintHash: 'BAD' }), 400],
    ];
    for (const [request, status] of cases) {
      const response = await handler(request);
      if (response.status !== status) throw new Error(`expected HTTP ${status}`);
    }
    if (calls.length !== 0) throw new Error('RPC called for an invalid request');
  },
);

Deno.test('renew rejects malformed, mismatched and bad-signature tokens before RPC', async () => {
  const { handler, calls, logs, pair } = await createHarness(async () => ({
    data: successRpcResult(),
    error: null,
  }));
  const validToken = await createSignedTestToken(pair);
  const invalidTokens = [
    alteredSignature(validToken),
    await createSignedTestToken(pair, {}, { alg: 'none' }),
    await createSignedTestToken(pair, {}, { kid: 'unknown-kid' }),
    await createSignedTestToken(pair, { iss: 'other-issuer' }),
    await createSignedTestToken(pair, { aud: 'other-audience' }),
  ];

  for (const token of invalidTokens) {
    const response = await handler(jsonRequest({ token, fingerprintHash: TEST_FINGERPRINT }));
    const body = (await readJson(response)) as { error: { code: string } };
    if (response.status !== 401 || body.error.code !== 'TOKEN_INVALID') {
      throw new Error('invalid token did not return TOKEN_INVALID');
    }
    const serialized = `${JSON.stringify(body)}${logs.join('')}`;
    if (serialized.includes(token) || serialized.includes(TEST_FINGERPRINT)) {
      throw new Error('token or fingerprint leaked in error or logs');
    }
  }

  const wrongDevice = await handler(
    jsonRequest({ token: validToken, fingerprintHash: 'b'.repeat(64) }),
  );
  const wrongDeviceBody = (await readJson(wrongDevice)) as { error: { code: string } };
  if (wrongDevice.status !== 401 || wrongDeviceBody.error.code !== 'TOKEN_INVALID') {
    throw new Error('fingerprint mismatch did not return TOKEN_INVALID');
  }
  if (calls.length !== 0) throw new Error('RPC called for invalid token input');
});

Deno.test('renew maps expiration grace and stops RPC after the grace period', async () => {
  const { handler, calls, pair } = await createHarness(async () => ({
    data: successRpcResult(),
    error: null,
  }));
  const withinGraceToken = await createSignedTestToken(pair, { exp: TEST_NOW - 10 });
  const withinGrace = await handler(
    jsonRequest({ token: withinGraceToken, fingerprintHash: TEST_FINGERPRINT }),
  );
  if (withinGrace.status !== 200 || calls.length !== 1) {
    throw new Error('token inside the grace period was not processed');
  }

  const outsideGraceToken = await createSignedTestToken(pair, {
    exp: TEST_NOW - 30 * 86400 - 1,
  });
  const outsideGrace = await handler(
    jsonRequest({ token: outsideGraceToken, fingerprintHash: TEST_FINGERPRINT }),
  );
  const body = (await readJson(outsideGrace)) as { error: { code: string } };
  if (outsideGrace.status !== 401 || body.error.code !== 'TOKEN_EXPIRED' || calls.length !== 1) {
    throw new Error('token outside the grace period was not rejected before RPC');
  }
});

Deno.test('renew maps every database result to the public error contract', async () => {
  const mappings = [
    ['invalid_license', 401, 'TOKEN_INVALID'],
    ['revoked', 403, 'LICENSE_REVOKED'],
    ['suspended', 403, 'LICENSE_SUSPENDED'],
    ['expired', 403, 'LICENSE_EXPIRED'],
    ['device_not_found', 403, 'DEVICE_NOT_ACTIVATED'],
    ['device_revoked', 403, 'DEVICE_REVOKED'],
  ] as const;
  for (const [result, status, code] of mappings) {
    const { handler, pair } = await createHarness(async () => ({
      data: { result },
      error: null,
    }));
    const token = await createSignedTestToken(pair);
    const response = await handler(jsonRequest({ token, fingerprintHash: TEST_FINGERPRINT }));
    const body = (await readJson(response)) as { error: { code: string } };
    if (response.status !== status || body.error.code !== code) {
      throw new Error(`unexpected mapping for ${result}`);
    }
  }
});

Deno.test(
  'renew returns a freshly signed grant using current database features and capped expiry',
  async () => {
    const licenseExpiresAt = new Date((TEST_NOW + 3600) * 1000).toISOString();
    const { handler, pair, publicKey, calls, logs } = await createHarness(async () => ({
      data: successRpcResult(licenseExpiresAt),
      error: null,
    }));
    const oldToken = await createSignedTestToken(pair);
    const oldClaims = testClaims();
    const response = await handler(
      jsonRequest({
        token: oldToken,
        fingerprintHash: TEST_FINGERPRINT,
        appVersion: ' \u00001.2.3\u007f ',
      }),
    );
    if (response.status !== 200) throw new Error('renewal did not return HTTP 200');
    const grant = LicenseGrantResponseSchema.parse(await readJson(response));
    const claims = await verifyLicenseToken(grant.token, {
      publicKeys: { [TEST_KEY_ID]: publicKey },
      nowSeconds: TEST_NOW,
      expectedFingerprint: TEST_FINGERPRINT,
    });
    if (
      claims.sub !== TEST_LICENSE_ID ||
      claims.jti === oldClaims.jti ||
      claims.dev !== TEST_FINGERPRINT ||
      claims.plan !== 'gaming' ||
      JSON.stringify(claims.features) !== JSON.stringify(TEST_FEATURES) ||
      claims.lexp !== TEST_NOW + 3600 ||
      claims.exp !== TEST_NOW + 3600 ||
      grant.expiresAt !== licenseExpiresAt ||
      grant.renewAfter !== new Date((TEST_NOW + 3600) * 1000).toISOString() ||
      JSON.stringify(grant.features) !== JSON.stringify(TEST_FEATURES) ||
      calls[0]?.p_license_id !== TEST_LICENSE_ID ||
      calls[0]?.p_fingerprint_hash !== TEST_FINGERPRINT ||
      calls[0]?.p_app_version !== '1.2.3'
    ) {
      throw new Error('renewal response or claims do not match current license data');
    }
    const logged = logs.join('');
    if (
      logged.includes(oldToken) ||
      logged.includes(grant.token) ||
      logged.includes(TEST_FINGERPRINT) ||
      logged.includes('ab'.repeat(32))
    ) {
      throw new Error('renewal logs exposed sensitive data');
    }
    if (claims.exp > claims.iat + LICENSE_TOKEN_TTL_SECONDS) {
      throw new Error('renewed token exceeded its maximum lifetime');
    }
  },
);

Deno.test('renew hides RPC exceptions and malformed responses', async () => {
  const marker = 'private-rpc-message';
  for (const rpc of [
    async () => {
      throw new Error(marker);
    },
    async () => undefined,
    async () => ({ data: { result: 'ok', license: { id: marker } }, error: null }),
  ]) {
    const { handler, pair, logs } = await createHarness(rpc);
    const token = await createSignedTestToken(pair);
    const response = await handler(jsonRequest({ token, fingerprintHash: TEST_FINGERPRINT }));
    const serialized = `${JSON.stringify(await readJson(response))}${logs.join('')}`;
    if (
      response.status !== 500 ||
      !serialized.includes('INTERNAL') ||
      serialized.includes(marker) ||
      serialized.includes(token) ||
      serialized.includes(TEST_FINGERPRINT)
    ) {
      throw new Error('RPC failure was not hidden behind a generic INTERNAL response');
    }
  }
});
