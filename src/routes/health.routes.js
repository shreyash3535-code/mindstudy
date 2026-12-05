import { Router } from 'express';
import { isGeminiConfigured } from '../services/geminiClient.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';

const router = Router();

/**
 * GET /api/health
 * Simple endpoint to verify that the Express backend is alive and reachable.
 */
router.get('/', (req, res) => {
  res.json({
    ok: true,
    app: 'MindStudy API',
    stage: 'Day 6 - Complete Adaptive MVP (Supabase & Deployment Ready)',
    timestamp: new Date().toISOString(),
    configured: {
      geminiApiKey: isGeminiConfigured(),
      supabase: isSupabaseConfigured()
    }
  });
});

export default router;
