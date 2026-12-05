# MindStudy — Supabase Setup & Deployment Guide

## 1. Setting Up Supabase (PostgreSQL + Auth + RLS)

1. Go to https://supabase.com/ and create a free account + New Project (named `mindstudy`).
2. Open **SQL Editor** in your Supabase dashboard, paste the entire contents of `supabase/schema.sql`, and click **Run**.
   - This creates all 9 tables (`profiles`, `subjects`, `study_materials`, `topics`, `quizzes`, `quiz_results`, `knowledge_analysis`, `learning_paths`, `tutor_messages`), the automatic `profiles` signup trigger, and **Row Level Security (RLS)** policies.
3. For quick hackathon testing, go to **Authentication → Providers → Email** and turn **OFF** *"Confirm email"* so new users can sign in immediately after signup.
4. Go to **Project Settings → API** and copy:
   - **Project URL** → `SUPABASE_URL`
   - **anon public key** → `SUPABASE_ANON_KEY`
5. Paste them into your `.env` file and restart `npm run dev` (`Ctrl + C`, then `npm run dev`).

---

## 2. Deploying MindStudy Live (Vercel or Render)

### Option A: Deploy on Vercel
1. Push your project to GitHub (`.env`, `node_modules/`, `uploads/`, and `data/` are already ignored by `.gitignore`).
2. Import the repository at https://vercel.com/.
3. Add these **Environment Variables** in Vercel Project Settings:
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL` (`gemini-3.5-flash-lite`)
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
4. Click **Deploy**. (`vercel.json` is already configured!)

> **Note on File Uploads on Vercel:** Vercel serverless functions have a 4.5 MB request body limit and ephemeral `/tmp` storage. For larger PDF/PPTX uploads (up to 15 MB) in a live demo, **Render** or **Railway** (standard Node.js web service running `npm start`) handles Express + Multer effortlessly.

### Option B: Deploy on Render (Recommended for Node.js + Multer)
1. Push your code to GitHub.
2. Create a new **Web Service** on https://render.com/ connected to your repo.
3. Build Command: `npm install`
4. Start Command: `npm start`
5. Add Environment Variables (`GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `GEMINI_MODEL`).
6. Deploy and open your live URL!

---

## 3. 3-Minute Hackathon Live Demo Checklist
1. **Dashboard:** Show clean SaaS UI and live backend + Gemini + Supabase status.
2. **My Materials:** Upload a handwritten note photo (OCR) or PDF/notes; highlight `Indexed in Gemini File Search` and Agent 1's extracted topics.
3. **AI Tutor:** Ask a question about the uploaded notes; point out the separation between *From Your Study Materials* and *General AI Explanation*, plus the grounded citation box.
4. **Quizzes:** Generate a mixed quiz from your notes, submit answers, and show instant grading + explanations.
5. **Analytics & Learning Path:** Show the color-coded Topic Mastery chart, missing prerequisite diagnosis, and updated adaptive roadmap.
