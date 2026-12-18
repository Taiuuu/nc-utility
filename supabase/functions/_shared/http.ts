import {
  LICENSE_ERROR_HTTP_STATUS,
  LICENSE_ERROR_CODES,
  type LicenseErrorCode,
} from '../../../packages/shared/src/licensing/index.ts';

export function jsonResponse(
  status: number,
  body: unknown,
  extraHeaders: HeadersInit = {},
): Response {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json');
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(JSON.stringify(body), { status, headers });
}

export function errorResponse(code: LicenseErrorCode, message?: string): Response {
  const status = LICENSE_ERROR_HTTP_STATUS[code];
  const defaultMessages: Record<LicenseErrorCode, string> = {
    INVALID_REQUEST: 'La solicitud no es válida.',
    METHOD_NOT_ALLOWED: 'Método no permitido.',
    PAYLOAD_TOO_LARGE: 'La solicitud es demasiado grande.',
    INVALID_KEY: 'La clave de licencia no es válida.',
    LICENSE_SUSPENDED: 'La licencia está suspendida.',
    LICENSE_REVOKED: 'La licencia fue revocada.',
    LICENSE_EXPIRED: 'La licencia venció.',
    DEVICE_LIMIT_REACHED: 'Se alcanzó el límite de dispositivos.',
    DEVICE_REVOKED: 'El dispositivo fue revocado.',
    DEVICE_NOT_ACTIVATED: 'El dispositivo no está activado.',
    TOKEN_INVALID: 'El token no es válido.',
    TOKEN_EXPIRED: 'El token venció.',
    RATE_LIMITED: 'Demasiados intentos. Probá nuevamente más tarde.',
    UNAUTHORIZED: 'No autorizado.',
    FORBIDDEN: 'Acceso denegado.',
    INTERNAL: 'Ocurrió un error interno.',
  };
  return jsonResponse(status, {
    error: {
      code,
      message: message ?? defaultMessages[code],
    },
  });
}

export function cleanOptional(value: string | undefined, maxLength: number): string | null {
  if (value === undefined) return null;
  const cleaned = [...value]
    .filter((character) => {
      const codePoint = character.codePointAt(0) ?? 0;
      return !(codePoint <= 31 || (codePoint >= 127 && codePoint <= 159));
    })
    .join('')
    .trim()
    .slice(0, maxLength);
  return cleaned.length > 0 ? cleaned : null;
}

export async function readJsonBody(
  request: Request,
  options: { method: string; maxBytes: number },
): Promise<{ ok: true; data: unknown } | { ok: false; response: Response }> {
  if (request.method !== options.method) {
    return { ok: false, response: errorResponse(LICENSE_ERROR_CODES.METHOD_NOT_ALLOWED) };
  }
  const mediaType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (mediaType !== 'application/json') {
    return { ok: false, response: errorResponse(LICENSE_ERROR_CODES.INVALID_REQUEST) };
  }
  const contentLength = request.headers.get('content-length');
  if (contentLength && Number(contentLength) > options.maxBytes) {
    return { ok: false, response: errorResponse(LICENSE_ERROR_CODES.PAYLOAD_TOO_LARGE) };
  }
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await request.arrayBuffer());
  } catch {
    return { ok: false, response: errorResponse(LICENSE_ERROR_CODES.INVALID_REQUEST) };
  }
  if (bytes.byteLength > options.maxBytes) {
    return { ok: false, response: errorResponse(LICENSE_ERROR_CODES.PAYLOAD_TOO_LARGE) };
  }
  try {
    return { ok: true, data: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) };
  } catch {
    return { ok: false, response: errorResponse(LICENSE_ERROR_CODES.INVALID_REQUEST) };
  }
}

export function parseBody<T>(
  schema: {
    safeParse: (data: unknown) => { success: true; data: T } | { success: false };
  },
  data: unknown,
): { ok: true; data: T } | { ok: false; response: Response } {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, response: errorResponse(LICENSE_ERROR_CODES.INVALID_REQUEST) };
  }
  return { ok: true, data: parsed.data };
}
