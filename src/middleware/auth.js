import {
  isSupabaseConfigured,
  getAnonSupabaseClient,
  getUserSupabaseClient
} from '../services/supabaseClient.js';

/**
 * Reads Bearer JWT token and attaches req.authContext.
 * - If Supabase is NOT configured yet: mode is 'local' (uses data/store.json).
 * - If Supabase IS configured: mode is 'supabase' with verified user + RLS client.
 */
export async function attachAuth(req, res, next) {
  if (!isSupabaseConfigured()) {
    req.authContext = { mode: 'local', user: null, supabase: null };
    return next();
  }

  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

  if (!token) {
    req.authContext = { mode: 'supabase', user: null, supabase: null };
    return next();
  }

  try {
    const anon = getAnonSupabaseClient();
    const { data, error } = await anon.auth.getUser(token);
    if (error || !data?.user) {
      req.authContext = { mode: 'supabase', user: null, supabase: null };
      return next();
    }

    req.authContext = {
      mode: 'supabase',
      user: {
        id: data.user.id,
        email: data.user.email,
        name: data.user.user_metadata?.name || data.user.email?.split('@')[0] || 'Student'
      },
      supabase: getUserSupabaseClient(token)
    };
    next();
  } catch {
    req.authContext = { mode: 'supabase', user: null, supabase: null };
    next();
  }
}

/**
 * Enforces authentication on protected API routes ONLY when Supabase is enabled.
 */
export function requireAuthIfSupabase(req, res, next) {
  if (req.authContext?.mode === 'supabase' && !req.authContext?.user) {
    return res.status(401).json({
      ok: false,
      authRequired: true,
      error: 'Please sign in to access your MindStudy account.'
    });
  }
  next();
}
