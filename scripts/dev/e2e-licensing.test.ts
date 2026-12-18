import { alterTokenSignature, decodeTokenClaims, errorCode } from './e2e-licensing.mjs';

Deno.test('E2E helper decodes claims without exposing the original token', () => {
  const claims = { sub: 'license-id', dev: 'a'.repeat(64), plan: 'gaming' };
  const encoded = btoa(JSON.stringify(claims))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
  const token = `header.${encoded}.signature`;
  const decoded = decodeTokenClaims(token);
  if (JSON.stringify(decoded) !== JSON.stringify(claims) || JSON.stringify(decoded) === token) {
    throw new Error('claims decoder did not return the expected safe object');
  }
});

Deno.test('E2E helper alters only the token signature', () => {
  const token = 'header.payload.ABCDE';
  const altered = alterTokenSignature(token);
  const [header, payload, signature] = altered.split('.');
  if (header !== 'header' || payload !== 'payload' || signature === 'ABCDE') {
    throw new Error('signature helper did not preserve the token body');
  }
});

Deno.test('E2E helper extracts only well-formed response error codes', () => {
  if (errorCode({ error: { code: 'TOKEN_INVALID' } }) !== 'TOKEN_INVALID') {
    throw new Error('valid response error code was not extracted');
  }
  if (errorCode({ error: { code: 4 } }) !== null || errorCode({}) !== null) {
    throw new Error('malformed error response was accepted');
  }
});
