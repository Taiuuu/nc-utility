import { LICENSE_TOKEN_VERSION } from '../../../packages/shared/src/licensing/index.ts';

Deno.serve((request: Request) => {
  if (request.method !== 'GET') {
    return new Response(
      JSON.stringify({
        error: {
          code: 'METHOD_NOT_ALLOWED',
          message: 'Método no permitido.',
        },
      }),
      {
        status: 405,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      },
    );
  }

  return new Response(
    JSON.stringify({
      ok: true,
      contracts: String(LICENSE_TOKEN_VERSION),
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    },
  );
});
