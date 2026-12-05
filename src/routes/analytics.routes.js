import { Router } from 'express';
import { loadUserState } from '../services/storageRepository.js';

const router = Router();

/**
 * GET /api/analytics
 * Returns real performance analytics, topic-wise mastery, recurring mistakes,
 * score history, and detected knowledge gaps.
 */
router.get('/', async (req, res, next) => {
  try {
    const store = await loadUserState(req.authContext);
    const quizResults = store.quizResults || [];
    const knowledgeAnalysis = store.knowledgeAnalysis || [];

    const totalQuizzes = quizResults.length;
    const averageScore = totalQuizzes
      ? Math.round(quizResults.reduce((s, r) => s + (r.percentage || 0), 0) / totalQuizzes)
      : 0;

    const strongTopics = knowledgeAnalysis.filter((k) => k.knowledgeStatus === 'strong');
    const averageTopics = knowledgeAnalysis.filter((k) => k.knowledgeStatus === 'average');
    const weakTopics = knowledgeAnalysis.filter((k) => k.knowledgeStatus === 'weak');

    // Chronological trend for Chart.js
    const trendSource = [...quizResults].slice(0, 12).reverse();
    const scoreTrend = {
      labels: trendSource.map((r, i) => `${r.subject.slice(0, 12)} #${i + 1}`),
      scores: trendSource.map((r) => r.percentage)
    };

    // Collect recurring mistakes / missed questions
    const recurringMistakes = knowledgeAnalysis
      .filter((k) => k.incorrectCount > 0)
      .map((k) => ({
        topic: k.topic,
        subject: k.subject,
        masteryLevel: k.masteryLevel,
        knowledgeStatus: k.knowledgeStatus,
        incorrectCount: k.incorrectCount,
        attempts: k.attempts,
        recurringMistake: k.recurringMistake,
        sampleMissedQuestion: k.sampleMissedQuestion
      }));

    res.json({
      ok: true,
      hasData: totalQuizzes > 0,
      overview: {
        totalQuizzes,
        averageScore,
        strongCount: strongTopics.length,
        averageCount: averageTopics.length,
        weakCount: weakTopics.length,
        totalMaterials: store.materials.length
      },
      topicMastery: knowledgeAnalysis,
      strongTopics,
      averageTopics,
      weakTopics,
      recurringMistakes,
      scoreTrend,
      knowledgeGapSummary: store.knowledgeGapSummary || null,
      quizHistory: quizResults.map((r) => ({
        id: r.id,
        quizTitle: r.quizTitle,
        subject: r.subject,
        topic: r.topic,
        difficulty: r.difficulty,
        score: r.score,
        totalMarks: r.totalMarks,
        percentage: r.percentage,
        createdAt: r.createdAt
      }))
    });
  } catch (err) {
    next(err);
  }
});

export default router;
