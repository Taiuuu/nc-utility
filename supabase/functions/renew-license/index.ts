import { createServiceSupabaseClient } from '../_shared/supabase.ts';
import { createRenewLicenseHandler } from './handler.ts';

const getEnv = (name: string) => Deno.env.get(name);
const client = createServiceSupabaseClient(getEnv);

Deno.serve(
  createRenewLicenseHandler({
    getEnv,
    renewLicense: (args) => client.rpc('renew_license_device', args),
    nowSeconds: () => Math.floor(Date.now() / 1000),
    randomUUID: () => crypto.randomUUID(),
  }),
);
