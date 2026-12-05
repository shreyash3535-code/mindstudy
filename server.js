import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

import { attachAuth, requireAuthIfSupabase } from './src/middleware/auth.js';
import authRoutes from './src/routes/auth.routes.js';
import healthRoutes from './src/routes/health.routes.js';
import dashboardRoutes from './src/routes/dashboard.routes.js';
import materialsRoutes from './src/routes/materials.routes.js';
import tutorRoutes from './src/routes/tutor.routes.js';
import quizzesRoutes from './src/routes/quizzes.routes.js';
import analyticsRoutes from './src/routes/analytics.routes.js';
import learningPathRoutes from './src/routes/learningPath.routes.js';

// Load secret values from the .env file into process.env
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Serve static frontend files from "public"
app.use(express.static(path.join(__dirname, 'public')));

// Attach auth context (local mode if Supabase is unset; JWT + RLS when Supabase is configured)
app.use('/api', attachAuth);

// Public API routes
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);

// Protected API routes (enforces sign-in when Supabase is enabled)
app.use('/api/dashboard', requireAuthIfSupabase, dashboardRoutes);
app.use('/api/materials', requireAuthIfSupabase, materialsRoutes);
app.use('/api/tutor', requireAuthIfSupabase, tutorRoutes);
app.use('/api/quizzes', requireAuthIfSupabase, quizzesRoutes);
app.use('/api/analytics', requireAuthIfSupabase, analyticsRoutes);
app.use('/api/learning-path', requireAuthIfSupabase, learningPathRoutes);

// Catch-all 404 handler for unknown API endpoints
app.use('/api', (req, res) => {
  res.status(404).json({
    ok: false,
    error: `API route not found: ${req.method} ${req.originalUrl}`
  });
});

// Global error handler
app.use((err, req, res, next) => {
  let message = err.message || 'An unexpected server error occurred.';
  try {
    const parsed = JSON.parse(message);
    if (parsed?.error?.message) {
      message = parsed.error.message;
    }
  } catch {
    // Keep plain string error message
  }

  console.error('Server error:', message);
  const status = err.name === 'MulterError' ? 400 : err.status || 500;
  res.status(status).json({
    ok: false,
    error: message
  });
});

// Start local server (Vercel imports the default export instead)
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`\n🚀 MindStudy server is running!`);
    console.log(`👉 Open in browser: http://localhost:${PORT}`);
    console.log(`👉 Health check:    http://localhost:${PORT}/api/health\n`);
  });
}

export default app;
