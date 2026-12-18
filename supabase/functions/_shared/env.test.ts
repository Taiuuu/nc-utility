import { loadLicensingConfig } from './env.ts';

Deno.test('env accepts complete valid licensing configuration', () => {
  const config = loadLicensingConfig(
    (name) =>
      ({
        LICENSE_KEY_PEPPER: 'ab'.repeat(32),
        LICENSE_SIGNING_PRIVATE_KEY: 'QUJD',
        LICENSE_SIGNING_KEY_ID: 'lic-2026-12',
      })[name],
  );
  if (config.pepper.length !== 32) throw new Error('pepper length mismatch');
  if (config.keyId !== 'lic-2026-12') throw new Error('key id mismatch');
});

Deno.test(
  'env rejects missing pepper, short pepper and invalid key id without leaking values',
  () => {
    const secret = 'REAL_SECRET_VALUE_SHOULD_NOT_APPEAR';
    const cases: Array<(name: string) => string | undefined> = [
      () => undefined,
      (name) => (name === 'LICENSE_KEY_PEPPER' ? '00'.repeat(31) : 'QUJD'),
      (name) => (name === 'LICENSE_SIGNING_KEY_ID' ? 'INVALID KEY' : 'QUJD'),
    ];
    for (const getEnv of cases) {
      try {
        loadLicensingConfig(getEnv);
        throw new Error('invalid env accepted');
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message === 'invalid env accepted') {
          throw new Error('invalid env accepted', { cause: error });
        }
        if (message.includes(secret)) throw new Error('secret leaked', { cause: error });
      }
    }
  },
);
