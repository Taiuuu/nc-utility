import { decodeBase64Url, encodeBase64Url } from './base64url.ts';

Deno.test('base64url round trip', () => {
  const text = 'NC-license-密钥';
  const bytes = new TextEncoder().encode(text);
  const encoded = encodeBase64Url(bytes);
  if (/=/.test(encoded) || /[+/]/.test(encoded))
    throw new Error('padding or standard alphabet found');
  const decoded = new TextDecoder().decode(decodeBase64Url(encoded));
  if (decoded !== text) throw new Error('round trip mismatch');
});

Deno.test('base64url rejects invalid characters', () => {
  for (const input of ['abc+', 'abc/', 'abc=', 'a']) {
    let rejected = false;
    try {
      decodeBase64Url(input);
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error(`accepted invalid base64url: ${input}`);
  }
});
