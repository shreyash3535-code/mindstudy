import { createClient } from '@supabase/supabase-js';

function getNormalizedSupabaseUrl() {
  const raw = process.env.SUPABASE_URL?.trim();
  if (!raw || raw === 'your_supabase_project_url_here' || !raw.startsWith('http')) {
    return '';
  }
  try {
    return new URL(raw).origin;
  } catch {
    return '';
  }
}

/**
 * Returns true when real Supabase URL & Anon Key are configured in .env.
 */
export function isSupabaseConfigured() {
  const url = getNormalizedSupabaseUrl();
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim();
  return Boolean(url && anonKey && anonKey !== 'your_supabase_anon_key_here');
}

/**
 * Public/Anon client for Auth operations (signUp, signInWithPassword, getUser).
 */
export function getAnonSupabaseClient() {
  if (!isSupabaseConfigured()) return null;
  return createClient(
    getNormalizedSupabaseUrl(),
    process.env.SUPABASE_ANON_KEY.trim(),
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

/**
 * User-scoped client that sends the student's JWT so Supabase Row Level Security (RLS)
 * automatically restricts every query to that student's rows.
 */
export function getUserSupabaseClient(accessToken) {
  if (!isSupabaseConfigured() || !accessToken) return null;
  return createClient(
    getNormalizedSupabaseUrl(),
    process.env.SUPABASE_ANON_KEY.trim(),
    {
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      },
      auth: { persistSession: false, autoRefreshToken: false }
    }
  );
}
