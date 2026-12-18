import { LICENSE_PUBLIC_KEYS } from '../../../packages/shared/src/licensing/index.ts';
import { createServiceSupabaseClient } from '../_shared/supabase.ts';
import { createActivateLicenseHandler } from './handler.ts';

const getEnv = (name: string) => Deno.env.get(name);
const client = createServiceSupabaseClient(getEnv);

Deno.serve(
  createActivateLicenseHandler({
    getEnv,
    activateLicense: (args) => client.rpc('activate_license_device', args),
    nowSeconds: () => Math.floor(Date.now() / 1000),
    randomUUID: () => crypto.randomUUID(),
    publicKeys: LICENSE_PUBLIC_KEYS,
  }),
);
