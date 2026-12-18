import { LICENSE_TOKEN_VERSION } from '../../../packages/shared/src/licensing/constants.ts';
import {
  checkLicensingHealth,
  createLicenseHealthHandler,
  type LicensingHealthDependencies,
} from './health.ts';

const KEY_ID = 'lic-test';
const PEPPER_VALUE = 'ab'.repeat(32);
const NOW_SECONDS = 1_800_000_000;

function encodeBase64(bytes: ArrayBuffer): string {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

async function createDependencies(): Promise<{
  dependencies: LicensingHealthDependencies;
  environment: Map<string, string>;
}> {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519', namedCurve: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const privateKey = encodeBase64(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const publicKey = encodeBase64(await crypto.subtle.exportKey('spki', pair.publicKey));
  const environment = new Map([
    ['LICENSE_KEY_PEPPER', PEPPER_VALUE],
    ['LICENSE_SIGNING_PRIVATE_KEY', privateKey],
    ['LICENSE_SIGNING_KEY_ID', KEY_ID],
  ]);
  return {
    dependencies: {
      getEnv: (name) => environment.get(name),
      nowSeconds: () => NOW_SECONDS,
      publicKeys: { [KEY_ID]: publicKey },
    },
    environment,
  };
}

function assertNoSecretValues(body: unknown, environment: Map<string, string>): void {
  const serialized = JSON.stringify(body);
  for (const name of ['LICENSE_KEY_PEPPER', 'LICENSE_SIGNING_PRIVATE_KEY']) {
    const value = environment.get(name);
    if (value && serialized.includes(value)) {
      throw new Error(`response exposed ${name}`);
    }
  }
}

Deno.test('health succeeds with valid config, signature, public key and HMAC', async () => {
  const { dependencies, environment } = await createDependencies();
  const result = await checkLicensingHealth(dependencies);

  if (result.status !== 200) throw new Error(`unexpected health status: ${result.status}`);
  if (
    result.body.ok !== true ||
    result.body.contracts !== String(LICENSE_TOKEN_VERSION) ||
    result.body.kid !== KEY_ID
  ) {
    throw new Error('unexpected health response');
  }
  assertNoSecretValues(result.body, environment);
});

Deno.test('health reports config failure when a required value is missing', async () => {
  const { dependencies, environment } = await createDependencies();
  environment.delete('LICENSE_SIGNING_PRIVATE_KEY');
  const result = await checkLicensingHealth(dependencies);

  if (result.status !== 503 || result.body.check !== 'config') {
    throw new Error('missing configuration was not reported');
  }
  assertNoSecretValues(result.body, environment);
});

Deno.test('health reports config failure for a short pepper', async () => {
  const { dependencies, environment } = await createDependencies();
  environment.set('LICENSE_KEY_PEPPER', 'ab'.repeat(31));
  const result = await checkLicensingHealth(dependencies);

  if (result.status !== 503 || result.body.check !== 'config') {
    throw new Error('short pepper was not reported');
  }
  assertNoSecretValues(result.body, environment);
});

Deno.test('health reports signing failure for an invalid private key', async () => {
  const { dependencies, environment } = await createDependencies();
  environment.set('LICENSE_SIGNING_PRIVATE_KEY', 'U0VDUkVU');
  const result = await checkLicensingHealth(dependencies);

  if (result.status !== 503 || result.body.check !== 'signing') {
    throw new Error('invalid private key was not reported');
  }
  assertNoSecretValues(result.body, environment);
});

Deno.test('health reports public_key failure when the registry does not match', async () => {
  const { dependencies, environment } = await createDependencies();
  const otherPair = await crypto.subtle.generateKey(
    { name: 'Ed25519', namedCurve: 'Ed25519' },
    true,
    ['sign', 'verify'],
  );
  const otherPublicKey = encodeBase64(await crypto.subtle.exportKey('spki', otherPair.publicKey));
  const result = await checkLicensingHealth({
    ...dependencies,
    publicKeys: { [KEY_ID]: otherPublicKey },
  });

  if (result.status !== 503 || result.body.check !== 'public_key') {
    throw new Error('public key mismatch was not reported');
  }
  assertNoSecretValues(result.body, environment);
});

Deno.test('health HTTP handler is GET-only and disables caching', async () => {
  const { dependencies } = await createDependencies();
  const handler = createLicenseHealthHandler(dependencies);
  const response = await handler(new Request('https://example.test/health'));
  if (response.status !== 200 || response.headers.get('Cache-Control') !== 'no-store') {
    throw new Error('GET health response headers are invalid');
  }

  const rejected = await handler(new Request('https://example.test/health', { method: 'POST' }));
  if (rejected.status !== 405 || rejected.headers.get('Cache-Control') !== 'no-store') {
    throw new Error('non-GET request was not rejected safely');
  }
});
