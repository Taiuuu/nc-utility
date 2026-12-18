import { z } from 'zod';
import { LICENSE_ERROR_CODES } from '../../../packages/shared/src/licensing/index.ts';
import { errorResponse, jsonResponse, parseBody, readJsonBody } from './http.ts';

Deno.test('JSON responses include security headers and no-store', () => {
  const response = jsonResponse(200, { ok: true });
  if (response.headers.get('Content-Type') !== 'application/json')
    throw new Error('content type mismatch');
  if (response.headers.get('Cache-Control') !== 'no-store')
    throw new Error('cache control mismatch');
  if (response.headers.get('X-Content-Type-Options') !== 'nosniff')
    throw new Error('nosniff mismatch');
});

Deno.test('http rejects wrong method and content type', async () => {
  const wrongMethod = await readJsonBody(new Request('http://localhost', { method: 'POST' }), {
    method: 'GET',
    maxBytes: 1024,
  });
  if (
    wrongMethod.ok ||
    (await wrongMethod.response.json()).error.code !== LICENSE_ERROR_CODES.METHOD_NOT_ALLOWED
  ) {
    throw new Error('wrong method not rejected');
  }

  const wrongType = await readJsonBody(
    new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: '{}',
    }),
    { method: 'POST', maxBytes: 1024 },
  );
  if (
    wrongType.ok ||
    (await wrongType.response.json()).error.code !== LICENSE_ERROR_CODES.INVALID_REQUEST
  ) {
    throw new Error('wrong content type not rejected');
  }

  const invalidMediaType = await readJsonBody(
    new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/jsonp' },
      body: '{}',
    }),
    { method: 'POST', maxBytes: 1024 },
  );
  if (invalidMediaType.ok) throw new Error('application/jsonp was accepted as JSON');
});

Deno.test('http rejects oversized and invalid JSON bodies', async () => {
  const oversized = await readJsonBody(
    new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': '1025' },
      body: '{}',
    }),
    { method: 'POST', maxBytes: 1024 },
  );
  if (
    oversized.ok ||
    (await oversized.response.json()).error.code !== LICENSE_ERROR_CODES.PAYLOAD_TOO_LARGE
  ) {
    throw new Error('oversized body not rejected');
  }

  const invalid = await readJsonBody(
    new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    }),
    { method: 'POST', maxBytes: 1024 },
  );
  if (
    invalid.ok ||
    (await invalid.response.json()).error.code !== LICENSE_ERROR_CODES.INVALID_REQUEST
  ) {
    throw new Error('invalid JSON not rejected');
  }
});

Deno.test('Zod parse body rejects unknown fields', () => {
  const result = parseBody(z.object({ value: z.string() }).strict(), { value: 'ok', extra: true });
  if (result.ok) throw new Error('unknown field accepted');
  if (result.response.status !== 400) throw new Error('invalid request status mismatch');
});

Deno.test('error response does not expose internals', async () => {
  const response = errorResponse(LICENSE_ERROR_CODES.INTERNAL);
  if (response.status !== 500) throw new Error('internal status mismatch');
  const body = await response.json();
  if (body.error.code !== LICENSE_ERROR_CODES.INTERNAL) throw new Error('error code mismatch');
});
