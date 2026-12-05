-- ============================================================
-- MindStudy - Supabase PostgreSQL Schema & Row Level Security
-- Run this entire script inside your Supabase SQL Editor.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Student',
  email TEXT,
  file_search_store_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Automatically create a profile row whenever a new user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1), 'Student'),
    NEW.email
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. subjects
CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_name TEXT NOT NULL,
  description TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, subject_name)
);

-- 3. study_materials
CREATE TABLE IF NOT EXISTS public.study_materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  subject_name TEXT NOT NULL DEFAULT 'General Study',
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL,
  file_category TEXT DEFAULT 'Document',
  extraction_method TEXT DEFAULT '',
  file_url TEXT DEFAULT '',
  gemini_file_reference TEXT,
  upload_status TEXT NOT NULL DEFAULT 'extracted_local',
  status_message TEXT DEFAULT '',
  summary TEXT DEFAULT '',
  extracted_text TEXT DEFAULT '',
  topics JSONB NOT NULL DEFAULT '[]'::jsonb,
  character_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. topics
CREATE TABLE IF NOT EXISTS public.topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  topic_name TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'intermediate',
  prerequisite_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
  key_concepts JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. quizzes
CREATE TABLE IF NOT EXISTS public.quizzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  topic_id UUID REFERENCES public.topics(id) ON DELETE SET NULL,
  quiz_title TEXT NOT NULL,
  subject_name TEXT NOT NULL DEFAULT 'All',
  topic_name TEXT NOT NULL DEFAULT 'All',
  difficulty TEXT NOT NULL DEFAULT 'intermediate',
  question_types JSONB NOT NULL DEFAULT '[]'::jsonb,
  questions JSONB NOT NULL,
  total_marks INTEGER NOT NULL DEFAULT 0,
  source_files JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. quiz_results
CREATE TABLE IF NOT EXISTS public.quiz_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  quiz_id UUID REFERENCES public.quizzes(id) ON DELETE CASCADE,
  quiz_title TEXT NOT NULL DEFAULT 'Study Quiz',
  subject_name TEXT NOT NULL DEFAULT 'General Study',
  topic_name TEXT NOT NULL DEFAULT 'All',
  difficulty TEXT NOT NULL DEFAULT 'intermediate',
  score INTEGER NOT NULL DEFAULT 0,
  total_marks INTEGER NOT NULL DEFAULT 0,
  percentage INTEGER NOT NULL DEFAULT 0,
  answers JSONB NOT NULL DEFAULT '[]'::jsonb,
  topic_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  recurring_mistakes JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. knowledge_analysis
CREATE TABLE IF NOT EXISTS public.knowledge_analysis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  topic_id UUID REFERENCES public.topics(id) ON DELETE SET NULL,
  subject_name TEXT NOT NULL,
  topic_name TEXT NOT NULL,
  mastery_level INTEGER NOT NULL DEFAULT 0,
  knowledge_status TEXT NOT NULL DEFAULT 'weak',
  attempts INTEGER NOT NULL DEFAULT 0,
  incorrect_count INTEGER NOT NULL DEFAULT 0,
  recurring_mistake BOOLEAN NOT NULL DEFAULT FALSE,
  sample_missed_question TEXT,
  last_analyzed TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, subject_name, topic_name)
);

-- 8. learning_paths
CREATE TABLE IF NOT EXISTS public.learning_paths (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  topic_id UUID REFERENCES public.topics(id) ON DELETE SET NULL,
  step_order INTEGER NOT NULL DEFAULT 1,
  step_type TEXT NOT NULL DEFAULT 'revision',
  subject_name TEXT NOT NULL DEFAULT 'General Study',
  topic_name TEXT NOT NULL DEFAULT 'Core Concept',
  title TEXT NOT NULL,
  recommendation TEXT NOT NULL,
  recommended_material TEXT DEFAULT '',
  action_type TEXT DEFAULT 'tutor',
  tutor_prompt TEXT DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'medium',
  completion_status TEXT NOT NULL DEFAULT 'pending',
  gap_summary JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. tutor_messages (persists AI Tutor chat history per student)
CREATE TABLE IF NOT EXISTS public.tutor_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  subject_name TEXT DEFAULT 'All',
  mode TEXT DEFAULT 'default',
  sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  used_rag BOOLEAN NOT NULL DEFAULT FALSE,
  grounded_in_docs BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- Row Level Security (RLS) Policies
-- Ensures each student can only access their own records.
-- ============================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_analysis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_paths ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutor_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own profile" ON public.profiles;
CREATE POLICY "Users manage own profile" ON public.profiles
  FOR ALL USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users manage own subjects" ON public.subjects;
CREATE POLICY "Users manage own subjects" ON public.subjects
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own materials" ON public.study_materials;
CREATE POLICY "Users manage own materials" ON public.study_materials
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own topics" ON public.topics;
CREATE POLICY "Users manage own topics" ON public.topics
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own quizzes" ON public.quizzes;
CREATE POLICY "Users manage own quizzes" ON public.quizzes
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own quiz results" ON public.quiz_results;
CREATE POLICY "Users manage own quiz results" ON public.quiz_results
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own knowledge analysis" ON public.knowledge_analysis;
CREATE POLICY "Users manage own knowledge analysis" ON public.knowledge_analysis
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own learning paths" ON public.learning_paths;
CREATE POLICY "Users manage own learning paths" ON public.learning_paths
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own tutor messages" ON public.tutor_messages;
CREATE POLICY "Users manage own tutor messages" ON public.tutor_messages
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Table-level grants required so the authenticated role can interact with RLS-protected tables
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
