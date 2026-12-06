import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { EnvConfig } from '../config/env.js';

export interface SupabaseClients {
  /** Service-role client for privileged backend operations ONLY. Never expose to frontend. */
  admin: SupabaseClient;
  /** Anon client for user-scoped auth flows. */
  anon: SupabaseClient;
}

export function createSupabaseClients(env: EnvConfig): SupabaseClients {
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  return { admin, anon };
}
