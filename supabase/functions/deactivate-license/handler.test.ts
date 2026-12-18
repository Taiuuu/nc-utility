import {
  LICENSE_ERROR_CODES,
  DeactivateResponseSchema,
} from '../../../packages/shared/src/licensing/index.ts';
import {
  alteredSignature,
  createSignedTestToken,
  createSigningFixture,
  jsonRequest,
  readJson,
  TEST_FINGERPRINT,
  TEST_LICENSE_ID,
  TEST_NOW,
} from '../_shared/license-test-utils.ts';
import { createDeactivateLicenseHandler, type DeactivateLicenseRpcArgs } from './handler.ts';

async function createHarness(rpc: (args: DeactivateLicenseRpcArgs) => Promise<unknown>) {
  const fixture = await createSigningFixture();
  const logs: string[] = [];
  const calls: DeactivateLicenseRpcArgs[] = [];
  const handler = createDeactivateLicenseHandler({
    getEnv: fixture.getEnv,
    deactivateLicense: async (args) => {
      calls.push(args);
      return await rpc(args);
    },
    nowSeconds: () => TEST_NOW,
    publicKeys: fixture.publicKeys,
    log: (entry) => logs.push(JSON.stringify(entry)),
  });
  return { ...fixture, handler, logs, calls };
}

Deno.test(
  'deactivate request validation rejects method, media type, size, JSON and unknown fields',
  async () => {
    const { handler, calls } = await createHarness(async () => ({
      data: { result: 'ok', deactivated: false },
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

Deno.test(
  'deactivate rejects invalid device tokens before RPC without leaking request data',
  async () => {
    const { handler, calls, logs, pair } = await createHarness(async () => ({
      data: { result: 'ok', deactivated: true },
      error: null,
    }));
    const validToken = await createSignedTestToken(pair);
    const invalidCases = [
      { token: alteredSignature(validToken), fingerprintHash: TEST_FINGERPRINT },
      {
        token: await createSignedTestToken(pair, {}, { alg: 'none' }),
        fingerprintHash: TEST_FINGERPRINT,
      },
      {
        token: await createSignedTestToken(pair, {}, { kid: 'unknown-kid' }),
        fingerprintHash: TEST_FINGERPRINT,
      },
      {
        token: await createSignedTestToken(pair, { iss: 'other-issuer' }),
        fingerprintHash: TEST_FINGERPRINT,
      },
      {
        token: await createSignedTestToken(pair, { aud: 'other-audience' }),
        fingerprintHash: TEST_FINGERPRINT,
      },
      { token: validToken, fingerprintHash: 'b'.repeat(64) },
    ];
    for (const input of invalidCases) {
      const response = await handler(jsonRequest(input));
      const body = (await readJson(response)) as { error: { code: string } };
      if (response.status !== 401 || body.error.code !== LICENSE_ERROR_CODES.TOKEN_INVALID) {
        throw new Error('invalid token did not return TOKEN_INVALID');
      }
      const serialized = `${JSON.stringify(body)}${logs.join('')}`;
      if (
        serialized.includes(input.token) ||
        serialized.includes(TEST_FINGERPRINT) ||
        serialized.includes('ab'.repeat(32))
      ) {
        throw new Error('request secrets leaked in response or logs');
      }
    }
    if (calls.length !== 0) throw new Error('RPC called for an invalid token');
  },
);

Deno.test('deactivate processes tokens within grace and rejects tokens outside it', async () => {
  const { handler, calls, pair } = await createHarness(async () => ({
    data: { result: 'ok', deactivated: false },
    error: null,
  }));
  const withinGraceToken = await createSignedTestToken(pair, { exp: TEST_NOW - 10 });
  const withinGrace = await handler(
    jsonRequest({ token: withinGraceToken, fingerprintHash: TEST_FINGERPRINT }),
  );
  const withinGraceBody = DeactivateResponseSchema.parse(await readJson(withinGrace));
  if (withinGrace.status !== 200 || withinGraceBody.deactivated || calls.length !== 1) {
    throw new Error('deactivation did not process a token inside grace');
  }

  const expiredToken = await createSignedTestToken(pair, {
    exp: TEST_NOW - 30 * 86400 - 1,
  });
  const outsideGrace = await handler(
    jsonRequest({ token: expiredToken, fingerprintHash: TEST_FINGERPRINT }),
  );
  const body = (await readJson(outsideGrace)) as { error: { code: string } };
  if (outsideGrace.status !== 401 || body.error.code !== 'TOKEN_EXPIRED' || calls.length !== 1) {
    throw new Error('token outside grace was not rejected before RPC');
  }
});

Deno.test('deactivate maps invalid licenses and rate limiting to generic errors', async () => {
  const mappings = [
    ['invalid_license', 401, 'TOKEN_INVALID'],
    ['too_many_deactivations', 429, 'RATE_LIMITED'],
  ] as const;
  for (const [result, status, code] of mappings) {
    const { handler, pair } = await createHarness(async () => ({
      data: { result },
      error: null,
    }));
    const token = await createSignedTestToken(pair);
    const response = await handler(jsonRequest({ token, fingerprintHash: TEST_FINGERPRINT }));
    const body = (await readJson(response)) as { error: { code: string; message: string } };
    if (response.status !== status || body.error.code !== code) {
      throw new Error(`unexpected mapping for ${result}`);
    }
    if (result === 'too_many_deactivations' && !body.error.message.includes('desactivaciones')) {
      throw new Error('rate limit message was not generic Spanish');
    }
  }
});

Deno.test('deactivate response preserves idempotent false and true outcomes', async () => {
  for (const deactivated of [true, false]) {
    const { handler, pair, calls, logs } = await createHarness(async () => ({
      data: { result: 'ok', deactivated },
      error: null,
    }));
    const token = await createSignedTestToken(pair);
    const response = await handler(jsonRequest({ token, fingerprintHash: TEST_FINGERPRINT }));
    const body = DeactivateResponseSchema.parse(await readJson(response));
    if (
      response.status !== 200 ||
      body.deactivated !== deactivated ||
      calls[0]?.p_license_id !== TEST_LICENSE_ID ||
      calls[0]?.p_fingerprint_hash !== TEST_FINGERPRINT
    ) {
      throw new Error('deactivation result did not preserve the RPC response');
    }
    if (logs.join('').includes(token) || logs.join('').includes(TEST_FINGERPRINT)) {
      throw new Error('deactivation success log exposed token or fingerprint');
    }
  }
});

Deno.test('deactivate hides RPC exceptions and malformed responses', async () => {
  const marker = 'private-rpc-message';
  for (const rpc of [
    async () => {
      throw new Error(marker);
    },
    async () => undefined,
    async () => ({ data: { result: 'ok', deactivated: 'yes' }, error: null }),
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
      throw new Error('RPC failure was not hidden behind generic INTERNAL');
    }
  }
});
