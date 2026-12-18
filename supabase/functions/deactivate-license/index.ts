import { createServiceSupabaseClient } from '../_shared/supabase.ts';
import { createDeactivateLicenseHandler } from './handler.ts';

const getEnv = (name: string) => Deno.env.get(name);
const client = createServiceSupabaseClient(getEnv);

Deno.serve(
  createDeactivateLicenseHandler({
    getEnv,
    deactivateLicense: (args) => client.rpc('deactivate_license_device', args),
    nowSeconds: () => Math.floor(Date.now() / 1000),
  }),
);
