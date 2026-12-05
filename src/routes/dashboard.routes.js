import { Router } from 'express';
import { loadUserState } from '../services/storageRepository.js';

const router = Router();

function toDayKey(dateInput) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Builds a real 7-day rolling timeline of study hours and quiz scores
 * from the student's actual materials, AI Tutor questions, and quiz results.
 */
function buildWeeklyProgress(store) {
  const days = [];
  const dayMap = new Map();
  const now = new Date();

  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = toDayKey(d);
    const label = d.toLocaleDateString('en-US', { weekday: 'short' });
    const entry = { key, label, studyHours: 0, quizScores: [] };
    days.push(entry);
    dayMap.set(key, entry);
  }

  for (const mat of store.materials || []) {
    const key = toDayKey(mat.createdAt);
    if (key && dayMap.has(key)) {
      dayMap.get(key).studyHours += 0.5;
    }
  }

  for (const msg of store.tutorHistory || []) {
    if (msg.role !== 'user') continue;
    const key = toDayKey(msg.createdAt);
    if (key && dayMap.has(key)) {
      dayMap.get(key).studyHours += 0.15;
    }
  }

  for (const quiz of store.quizResults || []) {
    const key = toDayKey(quiz.createdAt);
    if (key && dayMap.has(key)) {
      const bucket = dayMap.get(key);
      bucket.studyHours += 0.4;
      if (typeof quiz.percentage === 'number') {
        bucket.quizScores.push(quiz.percentage);
      }
    }
  }

  return {
    labels: days.map((d) => d.label),
    studyHours: days.map((d) => Number(d.studyHours.toFixed(2))),
    quizScores: days.map((d) =>
      d.quizScores.length > 0
        ? Math.round(d.quizScores.reduce((a, b) => a + b, 0) / d.quizScores.length)
        : null
    )
  };
}

/**
 * GET /api/dashboard
 * Always reflects real student materials, topics, study hours, quiz scores, and insights.
 */
router.get('/', async (req, res, next) => {
  try {
    const store = await loadUserState(req.authContext);
    const materials = store.materials || [];
    const quizResults = store.quizResults || [];
    const knowledgeAnalysis = store.knowledgeAnalysis || [];
    const tutorTurns = Math.floor((store.tutorHistory || []).length / 2);

    const hasAnyActivity =
      materials.length > 0 || quizResults.length > 0 || tutorTurns > 0;

    const avgScore = quizResults.length > 0
      ? Math.round(
          quizResults.reduce((sum, r) => sum + (r.percentage || 0), 0) / quizResults.length
        )
      : 0;

    const estimatedStudyHours = Number(
      (materials.length * 0.5 + quizResults.length * 0.4 + tutorTurns * 0.15).toFixed(1)
    );

    const weeklyProgress = buildWeeklyProgress(store);

    // Combine graded topic mastery with newly extracted topics that haven't been quizzed yet
    const topicMastery = knowledgeAnalysis.slice(0, 6).map((k) => ({
      subject: k.subject,
      topic: k.topic,
      mastery: k.masteryLevel,
      status: k.knowledgeStatus
    }));

    const seenKeys = new Set(
      topicMastery.map((t) => `${t.subject.toLowerCase()}::${t.topic.toLowerCase()}`)
    );

    if (topicMastery.length < 6) {
      for (const mat of materials) {
        for (const t of mat.topics || []) {
          if (!t.topicName) continue;
          const key = `${mat.subject.toLowerCase()}::${t.topicName.toLowerCase()}`;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            topicMastery.push({
              subject: mat.subject,
              topic: t.topicName,
              mastery: 0,
              status: 'untested'
            });
            if (topicMastery.length >= 6) break;
          }
        }
        if (topicMastery.length >= 6) break;
      }
    }

    const aiInsights = [];
    const gapSummary = store.knowledgeGapSummary;

    if (gapSummary?.missingPrerequisites?.length > 0) {
      const firstGap = gapSummary.missingPrerequisites[0];
      aiInsights.push({
        type: 'weakness',
        title: `Prerequisite Alert: ${firstGap.missingPrerequisite} -> ${firstGap.weakTopic}`,
        message: firstGap.reason
      });
    }

    if (knowledgeAnalysis.length > 0) {
      const weakest = knowledgeAnalysis[0];
      const strongest = knowledgeAnalysis[knowledgeAnalysis.length - 1];
      if (aiInsights.length === 0 && weakest.knowledgeStatus !== 'strong') {
        aiInsights.push({
          type: 'weakness',
          title: `Needs Focus: ${weakest.topic}`,
          message: `Your current mastery in ${weakest.topic} is ${weakest.masteryLevel}%. Practice a targeted quiz or ask AI Tutor to review core concepts.`
        });
      }
      if (strongest && strongest.masteryLevel >= 70) {
        aiInsights.push({
          type: 'strength',
          title: `Strong Performance in ${strongest.topic}`,
          message: `You have reached ${strongest.masteryLevel}% mastery in ${strongest.topic} across ${strongest.attempts} graded questions.`
        });
      }
    }

    if (aiInsights.length === 0 && materials.length > 0) {
      const latest = materials[0];
      aiInsights.push({
        type: 'strength',
        title: `Material Ready: ${latest.subject}`,
        message: `"${latest.fileName}" is processed with ${latest.topics?.length || 0} detected topic(s). Generate a quiz in Quizzes to measure your baseline mastery!`
      });
    }

    if (aiInsights.length === 0) {
      aiInsights.push({
        type: 'strength',
        title: 'Get Started with MindStudy',
        message: 'Upload your study notes in My Materials, ask AI Tutor a question, and take your first quiz to unlock personalized insights.'
      });
    }

    res.json({
      ok: true,
      isDemoData: !hasAnyActivity,
      student: {
        name: req.authContext?.user?.name || 'Student',
        greeting: `Welcome back to MindStudy, ${req.authContext?.user?.name || 'Student'}!`
      },
      stats: {
        totalMaterials: materials.length,
        totalMaterialsIsReal: true,
        studyHoursThisWeek: estimatedStudyHours,
        completedQuizzes: quizResults.length,
        averageScore: avgScore
      },
      weeklyProgress,
      topicMastery,
      aiInsights
    });
  } catch (err) {
    next(err);
  }
});

export default router;
