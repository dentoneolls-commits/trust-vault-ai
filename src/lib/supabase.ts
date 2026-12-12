import { createClient } from '@supabase/supabase-js';

// Normalize REST endpoint URL if /rest/v1/ suffix is present
const RAW_SUPABASE_URL = 'https://hbppabaqcueoyaxtbghp.supabase.co/rest/v1/';
export const SUPABASE_URL = RAW_SUPABASE_URL.replace(/\/rest\/v1\/?$/i, '');
export const SUPABASE_ANON_KEY = 'sb_publishable_C2omE4eY424MGtt0RX0vhg_hzvamhAD';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; status?: number; message?: string };
  const msg = String(err.message || '').toLowerCase();
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    err.status === 404 ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  );
}
