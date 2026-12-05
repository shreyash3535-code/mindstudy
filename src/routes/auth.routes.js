import { Router } from 'express';
import {
  isSupabaseConfigured,
  getAnonSupabaseClient
} from '../services/supabaseClient.js';

const router = Router();

/**
 * GET /api/auth/session
 * Tells the frontend whether Supabase auth is active and who is signed in.
 */
router.get('/session', (req, res) => {
  const supabaseEnabled = isSupabaseConfigured();
  res.json({
    ok: true,
    supabaseEnabled,
    authenticated: supabaseEnabled ? Boolean(req.authContext?.user) : true,
    user: req.authContext?.user || { name: 'Student', email: 'local-demo@mindstudy.app' }
  });
});

/**
 * POST /api/auth/signup
 */
router.post('/signup', async (req, res, next) => {
  try {
    if (!isSupabaseConfigured()) {
      return res.status(400).json({ ok: false, error: 'Supabase is not configured in .env yet.' });
    }

    const name = req.body.name?.trim() || 'Student';
    const email = req.body.email?.trim();
    const password = req.body.password;

    if (!email || !password || password.length < 6) {
      return res.status(400).json({
        ok: false,
        error: 'Valid email and password (at least 6 characters) are required.'
      });
    }

    const supabase = getAnonSupabaseClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { name } }
    });

    if (error) {
      return res.status(400).json({ ok: false, error: error.message });
    }

    if (!data.session) {
      return res.status(201).json({
        ok: true,
        requiresEmailConfirmation: true,
        message:
          'Account created! Check your email to confirm, or turn off "Confirm email" in Supabase Auth settings for instant sign-in.'
      });
    }

    res.status(201).json({
      ok: true,
      accessToken: data.session.access_token,
      user: {
        id: data.user.id,
        email: data.user.email,
        name
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/login
 */
router.post('/login', async (req, res, next) => {
  try {
    if (!isSupabaseConfigured()) {
      return res.status(400).json({ ok: false, error: 'Supabase is not configured in .env yet.' });
    }

    const email = req.body.email?.trim();
    const password = req.body.password;

    if (!email || !password) {
      return res.status(400).json({ ok: false, error: 'Email and password are required.' });
    }

    const supabase = getAnonSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      return res.status(401).json({ ok: false, error: error.message });
    }

    res.json({
      ok: true,
      accessToken: data.session.access_token,
      user: {
        id: data.user.id,
        email: data.user.email,
        name: data.user.user_metadata?.name || data.user.email?.split('@')[0] || 'Student'
      }
    });
  } catch (err) {
    next(err);
  }
});

export default router;
