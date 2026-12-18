import { createLicenseSql, parseCreateLicenseArgs } from './create-license.ts';
import { hashLicenseKey } from '../../supabase/functions/_shared/license-key.ts';
import { licenseKeyHint } from '../../packages/shared/src/licensing/index.ts';

const REPO = 'C:\\work\\nc-utility';
const SECRETS = 'C:\\Users\\owner\\NC-Secrets';
const PEPPER = new TextEncoder().encode('test-only-pepper-value-32-bytes-minimum');

function args(...values: string[]): string[] {
  return ['--secrets-dir', SECRETS, ...values];
}

Deno.test('create-license arguments enforce external secret dir and safe options', () => {
  const defaults = parseCreateLicenseArgs(['--secrets-dir', SECRETS], REPO, REPO);
  if (
    defaults.plan !== 'gaming' ||
    defaults.days !== null ||
    defaults.maxDevices !== 1 ||
    defaults.note !== null
  ) {
    throw new Error('default create-license options are incorrect');
  }
  const parsed = parseCreateLicenseArgs(
    args('--plan', 'gaming-plus', '--days', '7', '--max-devices', '10', '--note', 'e2e-test'),
    REPO,
    REPO,
  );
  if (parsed.days !== 7 || parsed.maxDevices !== 10 || parsed.note !== 'dev:e2e-test') {
    throw new Error('valid create-license options were not parsed');
  }

  const invalidCases = [
    ['--secrets-dir', `${REPO}\\private`],
    ...[
      ['--plan', 'Gaming'],
      ['--days', '0'],
      ['--days', '1.5'],
      ['--max-devices', '11'],
      ['--note', "unsafe' OR true"],
      ['--note', 'bad\u0000note'],
      ['--note', 'x'.repeat(201)],
    ].map((option) => ['--secrets-dir', SECRETS, ...option]),
  ];
  for (const invalid of invalidCases) {
    let rejected = false;
    try {
      parseCreateLicenseArgs(invalid, REPO, REPO);
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error('unsafe create-license arguments were accepted');
  }
});

Deno.test('generated SQL uses the HMAC and hint and never contains the plaintext key', async () => {
  const options = parseCreateLicenseArgs(
    args('--plan', 'gaming', '--days', '30', '--max-devices', '2', '--note', 'test-note'),
    REPO,
    REPO,
  );
  const result = await createLicenseSql(options, PEPPER);
  const expectedHash = await hashLicenseKey(PEPPER, result.key);
  if (
    !result.sql.includes(`'${expectedHash}'`) ||
    !result.sql.includes(`'${licenseKeyHint(result.key)}'`)
  ) {
    throw new Error('SQL does not include expected hash and hint');
  }
  if (result.sql.includes(result.key) || !result.sql.includes("'dev:test-note'")) {
    throw new Error('SQL exposed key or did not escape the development note correctly');
  }
  if (!/^[0-9a-f]{64}$/.test(expectedHash)) throw new Error('test HMAC is malformed');
});
