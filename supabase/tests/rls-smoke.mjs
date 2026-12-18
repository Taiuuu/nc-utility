import { log } from 'node:console';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { URL } from 'node:url';

const TABLES = [
  {
    name: 'admins',
    filter: 'user_id=eq.00000000-0000-0000-0000-000000000000',
    patch: { created_at: '2000-01-01T00:00:00Z' },
  },
  {
    name: 'features',
    filter: 'code=eq.__rls_smoke_nonexistent__',
    patch: { description: 'rls-smoke' },
  },
  {
    name: 'plans',
    filter: 'code=eq.__rls_smoke_nonexistent__',
    patch: { name: 'rls-smoke' },
  },
  {
    name: 'plan_features',
    filter:
      'plan_id=eq.00000000-0000-0000-0000-000000000000&feature_code=eq.__rls_smoke_nonexistent__',
    patch: { feature_code: '__rls_smoke_nonexistent__' },
  },
  {
    name: 'audit_log',
    filter: 'id=eq.-1',
    patch: { action: 'rls-smoke' },
  },
  {
    name: 'customers',
    filter: 'id=eq.00000000-0000-0000-0000-000000000000',
    patch: { display_name: 'rls-smoke' },
  },
  {
    name: 'licenses',
    filter: 'id=eq.00000000-0000-0000-0000-000000000000',
    patch: { notes: 'rls-smoke' },
  },
  {
    name: 'devices',
    filter: 'id=eq.00000000-0000-0000-0000-000000000000',
    patch: { device_name: 'rls-smoke' },
  },
  {
    name: 'pc_specs',
    filter: 'id=eq.00000000-0000-0000-0000-000000000000',
    patch: { source: 'manual' },
  },
  {
    name: 'bookings',
    filter: 'id=eq.00000000-0000-0000-0000-000000000000',
    patch: { status: 'confirmed' },
  },
  {
    name: 'service_records',
    filter: 'id=eq.00000000-0000-0000-0000-000000000000',
    patch: { outcome: 'success' },
  },
  {
    name: 'tweak_packs',
    filter: 'id=eq.00000000-0000-0000-0000-000000000000',
    patch: { status: 'published' },
  },
];

const results = [];

function isAllowedPublishableKey(key) {
  if (key.startsWith('sb_publishable_')) {
    return true;
  }

  const payload = key.split('.')[1];
  if (!payload) {
    return false;
  }

  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).role === 'anon';
  } catch {
    return false;
  }
}

function record(name, passed, details) {
  results.push({ name, passed, details });
}

async function expectDenied(name, url, init) {
  try {
    const response = await globalThis.fetch(url, init);
    const denied = response.status === 401 || response.status === 403;
    record(name, denied, `HTTP ${response.status}`);
  } catch (error) {
    record(name, false, error instanceof Error ? error.message : String(error));
  }
}

async function checkGet(baseUrl, apiKey, table) {
  try {
    const response = await globalThis.fetch(`${baseUrl}/rest/v1/${table.name}?select=*`, {
      headers: { apikey: apiKey },
    });

    if (response.status === 401 || response.status === 403) {
      record(`GET ${table.name}`, true, `HTTP ${response.status}`);
      return;
    }

    if (!response.ok) {
      record(`GET ${table.name}`, false, `HTTP ${response.status}`);
      return;
    }

    const rows = await response.json();
    const passed = Array.isArray(rows) && rows.length === 0;
    record(
      `GET ${table.name}`,
      passed,
      passed ? 'HTTP 200, 0 filas' : `HTTP ${response.status}, se recibieron datos`,
    );
  } catch (error) {
    record(`GET ${table.name}`, false, error instanceof Error ? error.message : String(error));
  }
}

async function run() {
  const rawUrl = process.env.SUPABASE_URL;
  const apiKey = process.env.SUPABASE_PUBLISHABLE_KEY;

  if (!rawUrl || !apiKey) {
    throw new Error('Faltan SUPABASE_URL y/o SUPABASE_PUBLISHABLE_KEY.');
  }

  if (!isAllowedPublishableKey(apiKey)) {
    throw new Error(
      'SUPABASE_PUBLISHABLE_KEY debe ser una clave sb_publishable_ o una clave anon legacy; no se aceptan claves secret/service_role.',
    );
  }

  let baseUrl;
  try {
    const parsedUrl = new URL(rawUrl);
    if (parsedUrl.protocol !== 'https:' || parsedUrl.username || parsedUrl.password) {
      throw new Error('Se requiere una URL HTTPS válida del proyecto Supabase.');
    }
    baseUrl = parsedUrl.origin;
  } catch (error) {
    throw new Error(
      `SUPABASE_URL inválida: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }

  const headers = {
    apikey: apiKey,
    'content-type': 'application/json',
    Prefer: 'return=minimal',
  };

  for (const table of TABLES) {
    await checkGet(baseUrl, apiKey, table);
    await expectDenied(`POST ${table.name}`, `${baseUrl}/rest/v1/${table.name}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    });
    await expectDenied(`PATCH ${table.name}`, `${baseUrl}/rest/v1/${table.name}?${table.filter}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(table.patch),
    });
    await expectDenied(`DELETE ${table.name}`, `${baseUrl}/rest/v1/${table.name}?${table.filter}`, {
      method: 'DELETE',
      headers,
    });
  }

  await expectDenied('POST rpc/is_admin', `${baseUrl}/rest/v1/rpc/is_admin`, {
    method: 'POST',
    headers,
    body: JSON.stringify({}),
  });
  await expectDenied('POST rpc/license_is_valid', `${baseUrl}/rest/v1/rpc/license_is_valid`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ p_status: 'active', p_expires_at: null }),
  });
  await expectDenied(
    'POST rpc/activate_license_device',
    `${baseUrl}/rest/v1/rpc/activate_license_device`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        p_key_hash: '0'.repeat(64),
        p_fingerprint_hash: '0'.repeat(64),
        p_device_name: null,
        p_os_version: null,
        p_app_version: null,
      }),
    },
  );
  await expectDenied(
    'POST rpc/renew_license_device',
    `${baseUrl}/rest/v1/rpc/renew_license_device`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        p_license_id: '00000000-0000-4000-8000-000000000000',
        p_fingerprint_hash: '0'.repeat(64),
        p_app_version: null,
      }),
    },
  );
  await expectDenied(
    'POST rpc/deactivate_license_device',
    `${baseUrl}/rest/v1/rpc/deactivate_license_device`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        p_license_id: '00000000-0000-4000-8000-000000000000',
        p_fingerprint_hash: '0'.repeat(64),
      }),
    },
  );

  log('RESULT | CASO                         | DETALLE');
  log('--------|------------------------------|------------------------------');
  for (const result of results) {
    log(`${result.passed ? 'PASS' : 'FAIL'}    | ${result.name.padEnd(28)} | ${result.details}`);
  }

  const failures = results.filter((result) => !result.passed).length;
  log(`\n${results.length - failures}/${results.length} casos correctos.`);
  process.exitCode = failures === 0 ? 0 : 1;
}

run().catch((error) => {
  log(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
