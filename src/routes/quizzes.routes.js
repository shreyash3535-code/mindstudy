import { Router } from 'express';
import crypto from 'crypto';

import {
  loadUserState,
  saveNewQuiz,
  saveQuizResultAndKnowledge,
  saveLearningPathData
} from '../services/storageRepository.js';
import { generateQuizAgent } from '../agents/quizAgent.js';
import { evaluateQuizPerformance } from '../agents/performanceAgent.js';
import { generateAdaptiveLearningPath } from '../agents/adaptiveLearningAgent.js';

const router = Router();

router.get('/options', async (req, res, next) => {
  try {
    const store = await loadUserState(req.authContext);
    const subjects = [...new Set(store.materials.map((m) => m.subject))].sort();

    const topicsBySubject = {};
    for (const mat of store.materials) {
      if (!topicsBySubject[mat.subject]) {
        topicsBySubject[mat.subject] = new Set();
      }
      for (const t of mat.topics || []) {
        if (t.topicName) {
          topicsBySubject[mat.subject].add(t.topicName);
        }
      }
    }

    const formattedTopics = {};
    for (const [subj, set] of Object.entries(topicsBySubject)) {
      formattedTopics[subj] = [...set].sort();
    }

    const recentResults = (store.quizResults || []).map((r) => ({
      id: r.id,
      quizId: r.quizId,
      quizTitle: r.quizTitle,
      subject: r.subject,
      topic: r.topic,
      difficulty: r.difficulty,
      score: r.score,
      totalMarks: r.totalMarks,
      percentage: r.percentage,
      createdAt: r.createdAt
    }));

    res.json({
      ok: true,
      hasMaterials: store.materials.length > 0,
      subjects,
      topicsBySubject: formattedTopics,
      recentResults
    });
  } catch (err) {
    next(err);
  }
});

router.post('/generate', async (req, res, next) => {
  try {
    const subject = req.body.subject?.trim() || 'All';
    const topic = req.body.topic?.trim() || 'All';
    const difficulty = req.body.difficulty?.trim() || 'intermediate';
    const count = Number(req.body.count) || 5;
    const questionTypes = Array.isArray(req.body.questionTypes)
      ? req.body.questionTypes
      : ['mcq', 'true_false'];

    const store = await loadUserState(req.authContext);
    const generated = await generateQuizAgent({
      materials: store.materials,
      subject,
      topic,
      difficulty,
      questionTypes,
      count
    });

    const quizRecord = {
      id: crypto.randomUUID(),
      quizTitle: generated.quizTitle,
      subject,
      topic,
      difficulty,
      questionTypes,
      questions: generated.questions,
      totalMarks: generated.totalMarks,
      sourceFiles: generated.sourceFiles,
      createdAt: new Date().toISOString()
    };

    await saveNewQuiz(req.authContext, quizRecord);

    const safeQuestions = quizRecord.questions.map(
      ({ correctAnswer, explanation, ...publicFields }) => publicFields
    );

    res.status(201).json({
      ok: true,
      quiz: {
        id: quizRecord.id,
        quizTitle: quizRecord.quizTitle,
        subject: quizRecord.subject,
        topic: quizRecord.topic,
        difficulty: quizRecord.difficulty,
        totalMarks: quizRecord.totalMarks,
        sourceFiles: quizRecord.sourceFiles,
        questions: safeQuestions
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/submit', async (req, res, next) => {
  try {
    const store = await loadUserState(req.authContext);
    const quiz = (store.quizzes || []).find((q) => q.id === req.params.id);
    if (!quiz) {
      return res.status(404).json({ ok: false, error: 'Quiz not found.' });
    }

    const answersMap = req.body.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    const evaluation = await evaluateQuizPerformance({
      quiz,
      answersMap,
      previousResults: store.quizResults || []
    });

    const resultRecord = {
      id: crypto.randomUUID(),
      quizId: quiz.id,
      quizTitle: quiz.quizTitle,
      subject: quiz.subject,
      topic: quiz.topic,
      difficulty: quiz.difficulty,
      score: evaluation.score,
      totalMarks: evaluation.totalMarks,
      percentage: evaluation.percentage,
      evaluatedAnswers: evaluation.evaluatedAnswers,
      topicBreakdown: evaluation.topicBreakdown,
      recurringMistakes: evaluation.recurringMistakes,
      createdAt: evaluation.createdAt
    };

    await saveQuizResultAndKnowledge(
      req.authContext,
      resultRecord,
      evaluation.updatedKnowledgeAnalysis
    );

    try {
      const adapted = await generateAdaptiveLearningPath({
        knowledgeAnalysis: evaluation.updatedKnowledgeAnalysis,
        materials: store.materials || [],
        topics: store.topics || []
      });
      await saveLearningPathData(
        req.authContext,
        adapted.learningPaths,
        adapted.knowledgeGapSummary
      );
    } catch (adaptErr) {
      console.error('Adaptive path update skipped:', adaptErr.message);
    }

    res.json({
      ok: true,
      result: resultRecord
    });
  } catch (err) {
    next(err);
  }
});

router.get('/results/:resultId', async (req, res, next) => {
  try {
    const store = await loadUserState(req.authContext);
    const result = (store.quizResults || []).find((r) => r.id === req.params.resultId);
    if (!result) {
      return res.status(404).json({ ok: false, error: 'Quiz result not found.' });
    }
    res.json({ ok: true, result });
  } catch (err) {
    next(err);
  }
});

export default router;
