import { LICENSE_PUBLIC_KEYS } from '../../../packages/shared/src/licensing/index.ts';
import { createLicenseHealthHandler } from '../_shared/health.ts';

Deno.serve(
  createLicenseHealthHandler({
    getEnv: (name) => Deno.env.get(name),
    nowSeconds: () => Math.floor(Date.now() / 1000),
    publicKeys: LICENSE_PUBLIC_KEYS,
  }),
);
