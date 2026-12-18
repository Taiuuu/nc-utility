import { createClient } from '@supabase/supabase-js';

export interface ActivationRpcClient {
  rpc(
    functionName: 'activate_license_device',
    args: {
      p_key_hash: string;
      p_fingerprint_hash: string;
      p_device_name: string | null;
      p_os_version: string | null;
      p_app_version: string | null;
    },
  ): PromiseLike<{ data: unknown; error: unknown }>;
  rpc(
    functionName: 'renew_license_device',
    args: {
      p_license_id: string;
      p_fingerprint_hash: string;
      p_app_version: string | null;
    },
  ): PromiseLike<{ data: unknown; error: unknown }>;
  rpc(
    functionName: 'deactivate_license_device',
    args: {
      p_license_id: string;
      p_fingerprint_hash: string;
    },
  ): PromiseLike<{ data: unknown; error: unknown }>;
}

function getServiceKey(getEnv: (name: string) => string | undefined): string {
  const secretKeysValue = getEnv('SUPABASE_SECRET_KEYS');
  if (secretKeysValue !== undefined) {
    let secretKeys: unknown;
    try {
      secretKeys = JSON.parse(secretKeysValue);
    } catch {
      throw new Error('Supabase service key is unavailable');
    }
    if (
      typeof secretKeys === 'object' &&
      secretKeys !== null &&
      'default' in secretKeys &&
      typeof secretKeys.default === 'string' &&
      secretKeys.default.length > 0
    ) {
      return secretKeys.default;
    }
    throw new Error('Supabase service key is unavailable');
  }

  const legacyServiceKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (legacyServiceKey) return legacyServiceKey;
  throw new Error('Supabase service key is unavailable');
}

export function createServiceSupabaseClient(
  getEnv: (name: string) => string | undefined,
): ActivationRpcClient {
  const url = getEnv('SUPABASE_URL');
  if (!url) throw new Error('Supabase URL is unavailable');

  const client = createClient(url, getServiceKey(getEnv), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return {
    rpc: async (functionName, args) => {
      const { data, error } = await client.rpc(functionName, args);
      return { data, error };
    },
  };
}
