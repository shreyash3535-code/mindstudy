import { readStore, writeStore } from './localStore.js';

/**
 * Ensures a subject row exists in Supabase and returns its UUID.
 */
async function ensureSubjectId(supabase, userId, subjectName) {
  const cleanName = (subjectName || 'General Study').trim();
  const { data: existing } = await supabase
    .from('subjects')
    .select('id')
    .eq('user_id', userId)
    .eq('subject_name', cleanName)
    .maybeSingle();

  if (existing?.id) return existing.id;

  const { data: inserted, error } = await supabase
    .from('subjects')
    .insert({ user_id: userId, subject_name: cleanName })
    .select('id')
    .single();

  if (error) throw new Error(error.message);
  return inserted.id;
}

/**
 * Loads the complete learning state for the current user (Supabase RLS or local store.json).
 */
export async function loadUserState(authContext) {
  if (authContext?.mode !== 'supabase' || !authContext?.supabase || !authContext?.user) {
    return readStore();
  }

  const { supabase, user } = authContext;

  const [
    profileRes,
    materialsRes,
    topicsRes,
    tutorRes,
    quizzesRes,
    resultsRes,
    knowledgeRes,
    pathsRes
  ] = await Promise.all([
    supabase.from('profiles').select('file_search_store_name').eq('id', user.id).maybeSingle(),
    supabase.from('study_materials').select('*').order('created_at', { ascending: false }),
    supabase.from('topics').select('*, subjects(subject_name)').order('created_at', { ascending: true }),
    supabase.from('tutor_messages').select('*').order('created_at', { ascending: true }).limit(40),
    supabase.from('quizzes').select('*').order('created_at', { ascending: false }).limit(50),
    supabase.from('quiz_results').select('*').order('created_at', { ascending: false }).limit(100),
    supabase.from('knowledge_analysis').select('*').order('mastery_level', { ascending: true }),
    supabase.from('learning_paths').select('*').order('step_order', { ascending: true })
  ]);

  const materials = (materialsRes.data || []).map((m) => ({
    id: m.id,
    fileName: m.file_name,
    fileType: m.file_type,
    fileCategory: m.file_category,
    extractionMethod: m.extraction_method,
    subject: m.subject_name,
    summary: m.summary,
    topics: m.topics || [],
    extractedText: m.extracted_text,
    characterCount: m.character_count,
    geminiFileReference: m.gemini_file_reference,
    uploadStatus: m.upload_status,
    statusMessage: m.status_message,
    createdAt: m.created_at
  }));

  const topics = (topicsRes.data || []).map((t) => ({
    id: t.id,
    subject: t.subjects?.subject_name || 'General Study',
    topicName: t.topic_name,
    difficulty: t.difficulty,
    prerequisites: t.prerequisite_topics || [],
    keyConcepts: t.key_concepts || []
  }));

  const tutorHistory = (tutorRes.data || []).map((msg) => ({
    id: msg.id,
    role: msg.role,
    text: msg.text,
    subject: msg.subject_name,
    mode: msg.mode,
    sources: msg.sources || [],
    usedRag: msg.used_rag,
    groundedInDocs: msg.grounded_in_docs,
    createdAt: msg.created_at
  }));

  const quizzes = (quizzesRes.data || []).map((q) => ({
    id: q.id,
    quizTitle: q.quiz_title,
    subject: q.subject_name,
    topic: q.topic_name,
    difficulty: q.difficulty,
    questionTypes: q.question_types || [],
    questions: q.questions || [],
    totalMarks: q.total_marks,
    sourceFiles: q.source_files || [],
    createdAt: q.created_at
  }));

  const quizResults = (resultsRes.data || []).map((r) => ({
    id: r.id,
    quizId: r.quiz_id,
    quizTitle: r.quiz_title,
    subject: r.subject_name,
    topic: r.topic_name,
    difficulty: r.difficulty,
    score: r.score,
    totalMarks: r.total_marks,
    percentage: r.percentage,
    evaluatedAnswers: r.answers || [],
    topicBreakdown: r.topic_breakdown || [],
    recurringMistakes: r.recurring_mistakes || [],
    createdAt: r.created_at
  }));

  const knowledgeAnalysis = (knowledgeRes.data || []).map((k) => ({
    id: k.id,
    subject: k.subject_name,
    topic: k.topic_name,
    masteryLevel: k.mastery_level,
    knowledgeStatus: k.knowledge_status,
    attempts: k.attempts,
    incorrectCount: k.incorrect_count,
    recurringMistake: k.recurring_mistake,
    sampleMissedQuestion: k.sample_missed_question,
    lastAnalyzed: k.last_analyzed
  }));

  const pathRows = pathsRes.data || [];
  const learningPaths = pathRows.map((p) => ({
    id: p.id,
    stepOrder: p.step_order,
    priority: p.priority,
    stepType: p.step_type,
    subject: p.subject_name,
    topic: p.topic_name,
    title: p.title,
    recommendation: p.recommendation,
    recommendedMaterial: p.recommended_material,
    actionType: p.action_type,
    tutorPrompt: p.tutor_prompt,
    completionStatus: p.completion_status
  }));

  const knowledgeGapSummary = pathRows[0]?.gap_summary || null;

  return {
    fileSearchStoreName: profileRes.data?.file_search_store_name || null,
    materials,
    topics,
    tutorHistory,
    quizzes,
    quizResults,
    knowledgeAnalysis,
    learningPaths,
    knowledgeGapSummary
  };
}

export async function getFileSearchStoreName(authContext) {
  if (authContext?.mode !== 'supabase' || !authContext?.supabase || !authContext?.user) {
    const store = await readStore();
    return store.fileSearchStoreName;
  }
  const { data } = await authContext.supabase
    .from('profiles')
    .select('file_search_store_name')
    .eq('id', authContext.user.id)
    .maybeSingle();
  return data?.file_search_store_name || null;
}

export async function saveFileSearchStoreName(authContext, storeName) {
  if (authContext?.mode !== 'supabase' || !authContext?.supabase || !authContext?.user) {
    const store = await readStore();
    store.fileSearchStoreName = storeName;
    await writeStore(store);
    return;
  }
  await authContext.supabase
    .from('profiles')
    .update({ file_search_store_name: storeName })
    .eq('id', authContext.user.id);
}

export async function saveNewMaterial(authContext, materialRecord) {
  if (authContext?.mode !== 'supabase' || !authContext?.supabase || !authContext?.user) {
    const store = await readStore();
    store.materials.unshift(materialRecord);
    for (const t of materialRecord.topics || []) {
      if (!t.topicName) continue;
      const exists = store.topics.some(
        (ex) =>
          ex.topicName.toLowerCase() === t.topicName.toLowerCase() &&
          ex.subject.toLowerCase() === materialRecord.subject.toLowerCase()
      );
      if (!exists) {
        store.topics.push({
          id: `${materialRecord.id}-${store.topics.length}`,
          subject: materialRecord.subject,
          topicName: t.topicName,
          difficulty: t.difficulty || 'intermediate',
          prerequisites: t.prerequisites || [],
          keyConcepts: t.keyConcepts || []
        });
      }
    }
    await writeStore(store);
    return materialRecord;
  }

  const { supabase, user } = authContext;
  const subjectId = await ensureSubjectId(supabase, user.id, materialRecord.subject);

  const { error } = await supabase.from('study_materials').insert({
    id: materialRecord.id,
    user_id: user.id,
    subject_id: subjectId,
    subject_name: materialRecord.subject,
    file_name: materialRecord.fileName,
    file_type: materialRecord.fileType,
    file_category: materialRecord.fileCategory,
    extraction_method: materialRecord.extractionMethod,
    file_url: '',
    gemini_file_reference: materialRecord.geminiFileReference,
    upload_status: materialRecord.uploadStatus,
    status_message: materialRecord.statusMessage,
    summary: materialRecord.summary,
    extracted_text: materialRecord.extractedText,
    topics: materialRecord.topics || [],
    character_count: materialRecord.characterCount,
    created_at: materialRecord.createdAt
  });
  if (error) throw new Error(error.message);

  for (const t of materialRecord.topics || []) {
    if (!t.topicName) continue;
    await supabase.from('topics').insert({
      user_id: user.id,
      subject_id: subjectId,
      topic_name: t.topicName,
      difficulty: t.difficulty || 'intermediate',
      prerequisite_topics: t.prerequisites || [],
      key_concepts: t.keyConcepts || []
    });
  }

  return materialRecord;
}

export async function updateMaterialIndexStatus(authContext, material) {
  if (authContext?.mode !== 'supabase' || !authContext?.supabase || !authContext?.user) {
    const store = await readStore();
    const target = store.materials.find((m) => m.id === material.id);
    if (target) {
      target.uploadStatus = material.uploadStatus;
      target.geminiFileReference = material.geminiFileReference;
      target.statusMessage = material.statusMessage;
      await writeStore(store);
    }
    return;
  }

  await authContext.supabase
    .from('study_materials')
    .update({
      upload_status: material.uploadStatus,
      gemini_file_reference: material.geminiFileReference,
      status_message: material.statusMessage
    })
    .eq('id', material.id)
    .eq('user_id', authContext.user.id);
}

export async function deleteMaterialRecord(authContext, materialId) {
  if (authContext?.mode !== 'supabase' || !authContext?.supabase || !authContext?.user) {
    const store = await readStore();
    const index = store.materials.findIndex((m) => m.id === materialId);
    if (index === -1) return null;
    const [removed] = store.materials.splice(index, 1);
    await writeStore(store);
    return removed;
  }

  const { data } = await authContext.supabase
    .from('study_materials')
    .delete()
    .eq('id', materialId)
    .eq('user_id', authContext.user.id)
    .select('id')
    .maybeSingle();

  return data ? { id: data.id } : null;
}

export async function appendTutorMessages(authContext, userMsg, assistantMsg) {
  if (authContext?.mode !== 'supabase' || !authContext?.supabase || !authContext?.user) {
    const store = await readStore();
    store.tutorHistory = [...(store.tutorHistory || []), userMsg, assistantMsg].slice(-40);
    await writeStore(store);
    return;
  }

  const { supabase, user } = authContext;
  await supabase.from('tutor_messages').insert([
    {
      id: userMsg.id,
      user_id: user.id,
      role: userMsg.role,
      text: userMsg.text,
      subject_name: userMsg.subject || 'All',
      mode: userMsg.mode || 'default',
      sources: [],
      used_rag: false,
      grounded_in_docs: false,
      created_at: userMsg.createdAt
    },
    {
      id: assistantMsg.id,
      user_id: user.id,
      role: assistantMsg.role,
      text: assistantMsg.text,
      subject_name: userMsg.subject || 'All',
      mode: userMsg.mode || 'default',
      sources: assistantMsg.sources || [],
      used_rag: Boolean(assistantMsg.usedRag),
      grounded_in_docs: Boolean(assistantMsg.groundedInDocs),
      created_at: assistantMsg.createdAt
    }
  ]);
}

export async function clearTutorMessages(authContext) {
  if (authContext?.mode !== 'supabase' || !authContext?.supabase || !authContext?.user) {
    const store = await readStore();
    store.tutorHistory = [];
    await writeStore(store);
    return;
  }

  await authContext.supabase
    .from('tutor_messages')
    .delete()
    .eq('user_id', authContext.user.id);
}

export async function saveNewQuiz(authContext, quizRecord) {
  if (authContext?.mode !== 'supabase' || !authContext?.supabase || !authContext?.user) {
    const store = await readStore();
    store.quizzes = [quizRecord, ...(store.quizzes || [])].slice(0, 50);
    await writeStore(store);
    return quizRecord;
  }

  const { supabase, user } = authContext;
  const { error } = await supabase.from('quizzes').insert({
    id: quizRecord.id,
    user_id: user.id,
    quiz_title: quizRecord.quizTitle,
    subject_name: quizRecord.subject,
    topic_name: quizRecord.topic,
    difficulty: quizRecord.difficulty,
    question_types: quizRecord.questionTypes || [],
    questions: quizRecord.questions,
    total_marks: quizRecord.totalMarks,
    source_files: quizRecord.sourceFiles || [],
    created_at: quizRecord.createdAt
  });
  if (error) throw new Error(error.message);
  return quizRecord;
}

export async function saveQuizResultAndKnowledge(authContext, resultRecord, knowledgeAnalysis) {
  if (authContext?.mode !== 'supabase' || !authContext?.supabase || !authContext?.user) {
    const store = await readStore();
    store.quizResults = [resultRecord, ...(store.quizResults || [])].slice(0, 100);
    store.knowledgeAnalysis = knowledgeAnalysis;
    await writeStore(store);
    return;
  }

  const { supabase, user } = authContext;
  const { error: resError } = await supabase.from('quiz_results').insert({
    id: resultRecord.id,
    user_id: user.id,
    quiz_id: resultRecord.quizId,
    quiz_title: resultRecord.quizTitle,
    subject_name: resultRecord.subject,
    topic_name: resultRecord.topic,
    difficulty: resultRecord.difficulty,
    score: resultRecord.score,
    total_marks: resultRecord.totalMarks,
    percentage: resultRecord.percentage,
    answers: resultRecord.evaluatedAnswers || [],
    topic_breakdown: resultRecord.topicBreakdown || [],
    recurring_mistakes: resultRecord.recurringMistakes || [],
    created_at: resultRecord.createdAt
  });
  if (resError) throw new Error(resError.message);

  // Replace knowledge_analysis rows cleanly with updated cumulative stats
  await supabase.from('knowledge_analysis').delete().eq('user_id', user.id);
  if (knowledgeAnalysis.length > 0) {
    const rows = knowledgeAnalysis.map((k) => ({
      user_id: user.id,
      subject_name: k.subject,
      topic_name: k.topic,
      mastery_level: k.masteryLevel,
      knowledge_status: k.knowledgeStatus,
      attempts: k.attempts,
      incorrect_count: k.incorrectCount,
      recurring_mistake: Boolean(k.recurringMistake),
      sample_missed_question: k.sampleMissedQuestion,
      last_analyzed: k.lastAnalyzed
    }));
    const { error: kError } = await supabase.from('knowledge_analysis').insert(rows);
    if (kError) throw new Error(kError.message);
  }
}

export async function saveLearningPathData(authContext, learningPaths, knowledgeGapSummary) {
  if (authContext?.mode !== 'supabase' || !authContext?.supabase || !authContext?.user) {
    const store = await readStore();
    store.learningPaths = learningPaths;
    store.knowledgeGapSummary = knowledgeGapSummary;
    await writeStore(store);
    return;
  }

  const { supabase, user } = authContext;
  await supabase.from('learning_paths').delete().eq('user_id', user.id);

  if (learningPaths.length > 0) {
    const rows = learningPaths.map((step, idx) => ({
      id: step.id,
      user_id: user.id,
      step_order: step.stepOrder || idx + 1,
      step_type: step.stepType,
      subject_name: step.subject,
      topic_name: step.topic,
      title: step.title,
      recommendation: step.recommendation,
      recommended_material: step.recommendedMaterial,
      action_type: step.actionType,
      tutor_prompt: step.tutorPrompt || '',
      priority: step.priority,
      completion_status: step.completionStatus || 'pending',
      gap_summary: idx === 0 ? knowledgeGapSummary : null
    }));
    const { error } = await supabase.from('learning_paths').insert(rows);
    if (error) throw new Error(error.message);
  }
}

export async function toggleLearningPathStep(authContext, stepId, requestedStatus) {
  if (authContext?.mode !== 'supabase' || !authContext?.supabase || !authContext?.user) {
    const store = await readStore();
    const step = (store.learningPaths || []).find((s) => s.id === stepId);
    if (!step) return null;
    step.completionStatus =
      requestedStatus === 'completed' || requestedStatus === 'pending'
        ? requestedStatus
        : step.completionStatus === 'completed'
        ? 'pending'
        : 'completed';
    await writeStore(store);
    return store;
  }

  const { supabase, user } = authContext;
  const { data: existing } = await supabase
    .from('learning_paths')
    .select('id, completion_status')
    .eq('id', stepId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (!existing) return null;

  const nextStatus =
    requestedStatus === 'completed' || requestedStatus === 'pending'
      ? requestedStatus
      : existing.completion_status === 'completed'
      ? 'pending'
      : 'completed';

  await supabase
    .from('learning_paths')
    .update({ completion_status: nextStatus })
    .eq('id', stepId)
    .eq('user_id', user.id);

  return loadUserState(authContext);
}
