import { log } from 'node:console';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { createInterface } from 'node:readline/promises';
import { URL } from 'node:url';

const API_BASE_PATH = '/functions/v1';
let passedChecks = 0;

export function decodeTokenClaims(token) {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) {
    throw new Error('El token recibido tiene un formato inválido.');
  }
  const payload = parts[1].replaceAll('-', '+').replaceAll('_', '/');
  const paddedPayload = payload.padEnd(Math.ceil(payload.length / 4) * 4, '=');
  try {
    const claims = JSON.parse(Buffer.from(paddedPayload, 'base64').toString('utf8'));
    if (typeof claims !== 'object' || claims === null || Array.isArray(claims)) {
      throw new Error('invalid claims');
    }
    return claims;
  } catch {
    throw new Error('No se pudieron decodificar los claims del token.');
  }
}

export function alterTokenSignature(token) {
  const [header, payload, signature] = token.split('.');
  if (!header || !payload || !signature) {
    throw new Error('El token recibido tiene un formato inválido.');
  }
  return `${header}.${payload}.${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`;
}

export function errorCode(responseBody) {
  if (
    typeof responseBody === 'object' &&
    responseBody !== null &&
    'error' in responseBody &&
    typeof responseBody.error === 'object' &&
    responseBody.error !== null &&
    'code' in responseBody.error &&
    typeof responseBody.error.code === 'string'
  ) {
    return responseBody.error.code;
  }
  return null;
}

function randomFingerprint() {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function safeClaimsForOutput(claims) {
  return {
    sub: claims.sub,
    jti: claims.jti,
    plan: claims.plan,
    features: claims.features,
    exp: claims.exp,
    lexp: claims.lexp,
  };
}

async function requestJson(url, apiKey, body) {
  try {
    const response = await globalThis.fetch(url, {
      method: 'POST',
      headers: {
        apikey: apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    let responseBody;
    try {
      responseBody = await response.json();
    } catch {
      responseBody = null;
    }
    return { status: response.status, body: responseBody };
  } catch {
    return { status: 0, body: null };
  }
}

function expectResult(step, response, expectedStatus, expectedCode = null) {
  const actualCode = errorCode(response.body);
  const passed =
    response.status === expectedStatus &&
    (expectedCode === null ? actualCode === null : actualCode === expectedCode);
  if (!passed) {
    log(`FAIL ${step}: HTTP ${response.status}${actualCode ? ` ${actualCode}` : ''}`);
    process.exitCode = 1;
    throw new Error(`Falló el paso ${step}.`);
  }
  passedChecks += 1;
  log(`PASS ${step}: HTTP ${response.status}${actualCode ? ` ${actualCode}` : ''}`);
}

function expectCondition(step, condition, message) {
  if (!condition) {
    log(`FAIL ${step}: ${message}`);
    process.exitCode = 1;
    throw new Error(`Falló el paso ${step}.`);
  }
  passedChecks += 1;
  log(`PASS ${step}`);
}

async function requireGrant(step, response) {
  expectResult(step, response, 200);
  if (
    typeof response.body !== 'object' ||
    response.body === null ||
    typeof response.body.token !== 'string' ||
    response.body.token.length === 0
  ) {
    log(`FAIL ${step}: la respuesta no contiene un grant válido.`);
    process.exitCode = 1;
    throw new Error(`Falló el paso ${step}: la respuesta no contiene un grant válido.`);
  }
  return response.body;
}

function decodeForStep(step, token) {
  try {
    return decodeTokenClaims(token);
  } catch {
    log(`FAIL ${step}: no se pudieron decodificar los claims.`);
    process.exitCode = 1;
    throw new Error(`Falló el paso ${step}.`);
  }
}

function requireEnvironment() {
  const url = process.env.SUPABASE_URL;
  const apiKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const licenseKey = process.env.NC_TEST_LICENSE_KEY;
  if (!url || !apiKey || !licenseKey) {
    throw new Error(
      'Faltan SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY y/o NC_TEST_LICENSE_KEY en el entorno.',
    );
  }

  let baseUrl;
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'https:' || parsedUrl.username || parsedUrl.password) {
      throw new Error('URL inválida');
    }
    baseUrl = parsedUrl.origin;
  } catch {
    throw new Error('SUPABASE_URL debe ser una URL HTTPS válida.');
  }
  return { baseUrl, apiKey, licenseKey };
}

async function runE2e() {
  const { baseUrl, apiKey, licenseKey } = requireEnvironment();
  const activateUrl = `${baseUrl}${API_BASE_PATH}/activate-license`;
  const renewUrl = `${baseUrl}${API_BASE_PATH}/renew-license`;
  const deactivateUrl = `${baseUrl}${API_BASE_PATH}/deactivate-license`;
  const fingerprintA = randomFingerprint();
  const fingerprintB = randomFingerprint();
  let tokenA;
  let tokenB;

  const activation = await requireGrant(
    '1 activar A',
    await requestJson(activateUrl, apiKey, {
      licenseKey,
      fingerprintHash: fingerprintA,
      appVersion: 'e2e-test',
    }),
  );
  const claimsA = decodeForStep('1 claims', activation.token);
  expectCondition(
    '1 validar claims',
    !(
      claimsA.dev !== fingerprintA ||
      typeof claimsA.plan !== 'string' ||
      !Array.isArray(claimsA.features) ||
      !Number.isSafeInteger(claimsA.iat) ||
      !Number.isSafeInteger(claimsA.exp) ||
      claimsA.exp <= claimsA.iat ||
      claimsA.exp > claimsA.iat + 7 * 86400 ||
      (claimsA.lexp !== null && (!Number.isSafeInteger(claimsA.lexp) || claimsA.exp > claimsA.lexp))
    ),
    'claims de activación inesperados',
  );
  tokenA = activation.token;
  log(`  claims: ${JSON.stringify(safeClaimsForOutput(claimsA))}`);

  const renewed = await requireGrant(
    '2 renovar A',
    await requestJson(renewUrl, apiKey, { token: tokenA, fingerprintHash: fingerprintA }),
  );
  const renewedClaims = decodeForStep('2 claims renovados', renewed.token);
  expectCondition('2 verificar jti nuevo', renewedClaims.jti !== claimsA.jti, 'el jti no cambió');
  tokenA = renewed.token;

  expectResult(
    '3 renovar A con huella B',
    await requestJson(renewUrl, apiKey, { token: tokenA, fingerprintHash: fingerprintB }),
    401,
    'TOKEN_INVALID',
  );
  expectResult(
    '4 renovar token alterado',
    await requestJson(renewUrl, apiKey, {
      token: alterTokenSignature(tokenA),
      fingerprintHash: fingerprintA,
    }),
    401,
    'TOKEN_INVALID',
  );
  expectResult(
    '5 cupo ocupado con B',
    await requestJson(activateUrl, apiKey, {
      licenseKey,
      fingerprintHash: fingerprintB,
      appVersion: 'e2e-test',
    }),
    409,
    'DEVICE_LIMIT_REACHED',
  );

  const deactivated = await requestJson(deactivateUrl, apiKey, {
    token: tokenA,
    fingerprintHash: fingerprintA,
  });
  expectResult('6 desactivar A', deactivated, 200);
  expectCondition('6 confirmar borrado', deactivated.body?.deactivated === true, 'no se borró A');

  const repeatedDeactivation = await requestJson(deactivateUrl, apiKey, {
    token: tokenA,
    fingerprintHash: fingerprintA,
  });
  expectResult('7 repetir desactivación A', repeatedDeactivation, 200);
  expectCondition(
    '7 confirmar idempotencia',
    repeatedDeactivation.body?.deactivated === false,
    'la repetición no fue idempotente',
  );

  expectResult(
    '8 renovar dispositivo borrado',
    await requestJson(renewUrl, apiKey, { token: tokenA, fingerprintHash: fingerprintA }),
    403,
    'DEVICE_NOT_ACTIVATED',
  );

  const activationB = await requireGrant(
    '9 activar B tras liberar cupo',
    await requestJson(activateUrl, apiKey, {
      licenseKey,
      fingerprintHash: fingerprintB,
      appVersion: 'e2e-test',
    }),
  );
  tokenB = activationB.token;

  for (let count = 2; count <= 4; count += 1) {
    const response = await requestJson(deactivateUrl, apiKey, {
      token: tokenB,
      fingerprintHash: fingerprintB,
    });
    if (count < 4) {
      expectResult(`10.${count} desactivar B`, response, 200);
      expectCondition(
        `10.${count} confirmar baja`,
        response.body?.deactivated === true,
        'no se desactivó B',
      );
      const reactivated = await requireGrant(
        `10.${count} reactivar B`,
        await requestJson(activateUrl, apiKey, {
          licenseKey,
          fingerprintHash: fingerprintB,
          appVersion: 'e2e-test',
        }),
      );
      tokenB = reactivated.token;
    } else {
      expectResult('10.4 límite de desactivaciones', response, 429, 'RATE_LIMITED');
    }
  }

  log(
    "Ejecutá en otra terminal: supabase db query --linked \"update public.licenses set status = 'revoked', revoked_at = now() where notes like 'dev:e2e%';\"",
  );
  const readline = createInterface({ input: process.stdin, output: process.stdout });
  try {
    await readline.question('Cuando termine la revocación, apretá Enter para continuar. ');
  } finally {
    readline.close();
  }
  expectCondition('11 revocación manual', true, '');

  expectResult(
    '12 renovar licencia revocada',
    await requestJson(renewUrl, apiKey, { token: tokenB, fingerprintHash: fingerprintB }),
    403,
    'LICENSE_REVOKED',
  );
  log(
    'Limpieza manual: supabase db query --linked "delete from public.licenses where notes like \'dev:e2e%\';"',
  );
  log(`Resumen: ${passedChecks} comprobaciones PASS.`);
}

const currentScript = process.argv[1]?.replaceAll('\\', '/');
if (currentScript && new URL(import.meta.url).pathname.endsWith(currentScript)) {
  runE2e().catch((error) => {
    log(error instanceof Error ? error.message : 'Falló la prueba E2E.');
    process.exitCode = 1;
  });
}
