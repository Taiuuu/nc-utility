import {
  ActivateRequestSchema,
  LicenseGrantResponseSchema,
  LICENSE_TOKEN_TTL_SECONDS,
  computeLicenseKeyChecksum,
  formatLicenseKey,
} from '../../../packages/shared/src/licensing/index.ts';
import { verifyLicenseToken } from '../_shared/token.ts';
import { createActivateLicenseHandler, type ActivateLicenseRpcArgs } from './handler.ts';

const NOW_SECONDS = 1_800_000_000;
const KEY_ID = 'lic-test';
const LICENSE_ID = '00000000-0000-4000-8000-000000000101';
const DEVICE_ID = '00000000-0000-4000-8000-000000000102';
const FINGERPRINT = 'a'.repeat(64);
const PEPPER = 'ab'.repeat(32);
const FEATURES = ['before-after.report', 'monitor.basic', 'tweaks.gaming'];

function encodeBase64(bytes: ArrayBuffer): string {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function validKey(): string {
  const payload = '0123456789ABCDE';
  return formatLicenseKey(`${payload}${computeLicenseKeyChecksum(payload)}`);
}

async function createHarness(rpc: (args: ActivateLicenseRpcArgs) => Promise<unknown>) {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519', namedCurve: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const environment = new Map([
    ['LICENSE_KEY_PEPPER', PEPPER],
    [
      'LICENSE_SIGNING_PRIVATE_KEY',
      encodeBase64(await crypto.subtle.exportKey('pkcs8', pair.privateKey)),
    ],
    ['LICENSE_SIGNING_KEY_ID', KEY_ID],
  ]);
  const logs: string[] = [];
  const calls: ActivateLicenseRpcArgs[] = [];
  const handler = createActivateLicenseHandler({
    getEnv: (name) => environment.get(name),
    activateLicense: async (args) => {
      calls.push(args);
      return await rpc(args);
    },
    nowSeconds: () => NOW_SECONDS,
    randomUUID: () => crypto.randomUUID(),
    publicKeys: { [KEY_ID]: encodeBase64(await crypto.subtle.exportKey('spki', pair.publicKey)) },
    log: (entry) => logs.push(JSON.stringify(entry)),
  });
  return { handler, environment, logs, calls, publicKey: pair.publicKey };
}

function activationRequest(
  payload: unknown,
  options: { method?: string; contentType?: string } = {},
): Request {
  const method = options.method ?? 'POST';
  return new Request('https://example.test/activate', {
    method,
    headers: { 'content-type': options.contentType ?? 'application/json' },
    body:
      method === 'GET' || method === 'HEAD'
        ? undefined
        : typeof payload === 'string'
          ? payload
          : JSON.stringify(payload),
  });
}

async function readJson(response: Response): Promise<unknown> {
  return await response.json();
}

Deno.test(
  'HTTP request validation rejects bad methods, media types, size, JSON and fields',
  async () => {
    const { handler, calls } = await createHarness(async () => ({
      data: { result: 'invalid_key' },
      error: null,
    }));
    const base = { licenseKey: validKey(), fingerprintHash: FINGERPRINT };
    const cases: Array<[Request, number]> = [
      [activationRequest(base, { method: 'GET' }), 405],
      [activationRequest(base, { contentType: 'text/plain' }), 400],
      [activationRequest('x'.repeat(4097)), 413],
      [activationRequest('{invalid'), 400],
      [activationRequest({ ...base, unexpected: true }), 400],
      [activationRequest({ ...base, fingerprintHash: 'BAD' }), 400],
    ];

    for (const [request, expectedStatus] of cases) {
      const response = await handler(request);
      if (response.status !== expectedStatus) throw new Error(`expected HTTP ${expectedStatus}`);
    }
    if (calls.length !== 0) throw new Error('RPC called for an invalid request');
  },
);

Deno.test('bad checksum returns INVALID_KEY without calling the database', async () => {
  const { handler, calls } = await createHarness(async () => ({ data: null, error: null }));
  const response = await handler(
    activationRequest({ licenseKey: 'NC-0123-4567-89AB-CDEF', fingerprintHash: FINGERPRINT }),
  );
  const body = (await readJson(response)) as { error: { code: string } };
  if (response.status !== 401 || body.error.code !== 'INVALID_KEY' || calls.length !== 0) {
    throw new Error('invalid key was not rejected before the RPC');
  }
});

Deno.test('every database error result maps to its public status and code', async () => {
  const mappings = [
    ['invalid_key', 401, 'INVALID_KEY'],
    ['revoked', 403, 'LICENSE_REVOKED'],
    ['suspended', 403, 'LICENSE_SUSPENDED'],
    ['expired', 403, 'LICENSE_EXPIRED'],
    ['device_revoked', 403, 'DEVICE_REVOKED'],
    ['device_limit', 409, 'DEVICE_LIMIT_REACHED'],
  ] as const;

  for (const [result, status, code] of mappings) {
    const { handler } = await createHarness(async () => ({ data: { result }, error: null }));
    const response = await handler(
      activationRequest({ licenseKey: validKey(), fingerprintHash: FINGERPRINT }),
    );
    const body = (await readJson(response)) as { error: { code: string } };
    if (response.status !== status || body.error.code !== code) {
      throw new Error(`unexpected mapping for ${result}`);
    }
  }
});

Deno.test(
  'RPC failures and malformed responses return generic errors without request data',
  async () => {
    const key = validKey();
    for (const rpc of [
      async () => {
        throw new Error(`private failure ${key}`);
      },
      async () => undefined,
      async () => ({ data: { result: 'ok', license: { id: key } }, error: null }),
    ]) {
      const { handler, logs, calls } = await createHarness(rpc);
      const response = await handler(
        activationRequest({ licenseKey: key, fingerprintHash: FINGERPRINT }),
      );
      const serialized = `${JSON.stringify(await readJson(response))}${logs.join('')}`;
      if (response.status !== 500 || !serialized.includes('INTERNAL')) {
        throw new Error('RPC failure was not mapped to INTERNAL');
      }
      if (
        serialized.includes(key) ||
        serialized.includes(FINGERPRINT) ||
        serialized.includes(String(calls[0]?.p_key_hash))
      ) {
        throw new Error('error body or log exposed request data');
      }
    }
  },
);

Deno.test('invalid server configuration returns generic INTERNAL before the RPC', async () => {
  const { handler, environment, calls, logs } = await createHarness(async () => ({
    data: { result: 'invalid_key' },
    error: null,
  }));
  environment.delete('LICENSE_KEY_PEPPER');
  const key = validKey();
  const response = await handler(
    activationRequest({ licenseKey: key, fingerprintHash: FINGERPRINT }),
  );
  const body = await readJson(response);
  const serialized = `${JSON.stringify(body)}${logs.join('')}`;
  if (
    response.status !== 500 ||
    calls.length !== 0 ||
    serialized.includes(key) ||
    serialized.includes(FINGERPRINT)
  ) {
    throw new Error('invalid configuration was not handled generically');
  }
});

Deno.test(
  'successful activation returns a signed grant with capped expiry and unique jti',
  async () => {
    const key = validKey();
    const responses: Response[] = [];
    const { handler, publicKey, calls, logs } = await createHarness(async () => ({
      data: {
        result: 'ok',
        license: {
          id: LICENSE_ID,
          plan_code: 'gaming',
          plan_name: 'Gaming',
          features: FEATURES,
          expires_at: null,
        },
        device_id: DEVICE_ID,
        new_device: true,
      },
      error: null,
    }));
    for (let index = 0; index < 2; index += 1) {
      responses.push(
        await handler(
          activationRequest({
            licenseKey: key,
            fingerprintHash: FINGERPRINT,
            deviceName: '  PC\u0000 de prueba ',
            osVersion: '\u0009 Windows ',
            appVersion: ' 1.2.3 ',
          }),
        ),
      );
    }

    const claims = [];
    for (const response of responses) {
      if (response.status !== 200) throw new Error('activation did not return HTTP 200');
      const body = LicenseGrantResponseSchema.parse(await readJson(response));
      const verified = await verifyLicenseToken(body.token, {
        publicKeys: { [KEY_ID]: publicKey },
        nowSeconds: NOW_SECONDS,
        expectedFingerprint: FINGERPRINT,
      });
      claims.push(verified);
      if (
        verified.sub !== LICENSE_ID ||
        verified.plan !== 'gaming' ||
        JSON.stringify(verified.features) !== JSON.stringify(FEATURES) ||
        verified.exp !== NOW_SECONDS + LICENSE_TOKEN_TTL_SECONDS ||
        body.expiresAt !== new Date(verified.exp * 1000).toISOString()
      ) {
        throw new Error('successful grant claims are incorrect');
      }
    }
    if (claims[0]?.jti === claims[1]?.jti) throw new Error('jti was reused');

    const nearExpiryHarness = await createHarness(async () => ({
      data: {
        result: 'ok',
        license: {
          id: LICENSE_ID,
          plan_code: 'gaming',
          plan_name: 'Gaming',
          features: FEATURES,
          expires_at: new Date((NOW_SECONDS + 3600) * 1000).toISOString(),
        },
        device_id: DEVICE_ID,
        new_device: true,
      },
      error: null,
    }));
    const nearExpiryResponse = await nearExpiryHarness.handler(
      activationRequest({ licenseKey: key, fingerprintHash: FINGERPRINT }),
    );
    const nearExpiryBody = LicenseGrantResponseSchema.parse(await readJson(nearExpiryResponse));
    const nearExpiryClaims = await verifyLicenseToken(nearExpiryBody.token, {
      publicKeys: { [KEY_ID]: nearExpiryHarness.publicKey },
      nowSeconds: NOW_SECONDS,
      expectedFingerprint: FINGERPRINT,
    });
    if (
      nearExpiryClaims.lexp !== NOW_SECONDS + 3600 ||
      nearExpiryClaims.exp !== nearExpiryClaims.lexp ||
      Date.parse(nearExpiryBody.renewAfter) !== (NOW_SECONDS + 3600) * 1000
    ) {
      throw new Error('token expiry exceeded the license expiration');
    }

    if (
      calls[0]?.p_device_name !== 'PC de prueba' ||
      calls[0]?.p_os_version !== 'Windows' ||
      calls[0]?.p_app_version !== '1.2.3'
    ) {
      throw new Error('optional device metadata was not sanitized');
    }
    const logged = logs.join('');
    if (
      logged.includes(key) ||
      logged.includes(FINGERPRINT) ||
      logged.includes(String(calls[0]?.p_key_hash)) ||
      logged.includes('eyJ')
    ) {
      throw new Error('success logs exposed sensitive activation data');
    }
    if (
      !ActivateRequestSchema.safeParse({ licenseKey: key, fingerprintHash: FINGERPRINT }).success
    ) {
      throw new Error('test activation request was unexpectedly invalid');
    }
  },
);
