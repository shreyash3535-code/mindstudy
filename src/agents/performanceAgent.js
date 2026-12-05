import { getGeminiClient, GEMINI_MODEL } from '../services/geminiClient.js';

export function classifyMastery(percentage) {
  if (percentage >= 80) return 'strong';
  if (percentage >= 55) return 'average';
  return 'weak';
}

/**
 * Uses Gemini to fairly evaluate open-ended short_answer and concept responses in one batched call.
 */
async function gradeOpenEndedBatch(openItems) {
  if (openItems.length === 0) return {};

  const ai = getGeminiClient();
  if (!ai) {
    // Simple keyword fallback if key is missing
    const fallback = {};
    for (const item of openItems) {
      const expectedWords = item.correctAnswer.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
      const userLower = item.userAnswer.toLowerCase();
      const hits = expectedWords.filter((w) => userLower.includes(w)).length;
      const ratio = expectedWords.length ? hits / expectedWords.length : 0;
      const marks = ratio >= 0.5 ? item.maxMarks : ratio >= 0.25 ? 1 : 0;
      fallback[item.id] = {
        marksAwarded: marks,
        isCorrect: marks >= item.maxMarks * 0.6,
        feedback: marks > 0 ? 'Partially or mostly matches key terms.' : 'Key concepts from the expected answer were missing.'
      };
    }
    return fallback;
  }

  const prompt = [
    'You are Agent 4 (Performance Analysis Agent) grading student open-ended answers.',
    'Compare each student answer against the reference answer fairly based on conceptual accuracy, not exact wording.',
    'Return ONLY valid JSON matching this schema:',
    '{',
    '  "grades": [',
    '    {',
    '      "id": "string",',
    '      "marksAwarded": number (integer from 0 up to maxMarks),',
    '      "isCorrect": boolean (true if marksAwarded >= 60% of maxMarks),',
    '      "feedback": "string (1-2 supportive sentences explaining what was right or missing)"',
    '    }',
    '  ]',
    '}',
    '',
    'Questions to grade:',
    JSON.stringify(
      openItems.map((q) => ({
        id: q.id,
        question: q.question,
        referenceAnswer: q.correctAnswer,
        studentAnswer: q.userAnswer,
        maxMarks: q.maxMarks
      })),
      null,
      2
    )
  ].join('\n');

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json'
    }
  });

  const gradedMap = {};
  try {
    const parsed = JSON.parse(response.text || '{}');
    for (const item of parsed.grades || []) {
      gradedMap[item.id] = item;
    }
  } catch {
    // Fallback handled per item below
  }
  return gradedMap;
}

/**
 * Recalculates cumulative knowledgeAnalysis across ALL historical quiz results.
 */
export function computeKnowledgeAnalysis(allResults) {
  const topicStats = new Map();

  for (const result of allResults) {
    const subject = result.subject || 'General Study';
    for (const ans of result.evaluatedAnswers || []) {
      const topic = ans.topic || 'General Concept';
      const key = `${subject.toLowerCase()}::${topic.toLowerCase()}`;

      if (!topicStats.has(key)) {
        topicStats.set(key, {
          topic,
          subject,
          marksAwarded: 0,
          maxMarks: 0,
          attempts: 0,
          incorrectCount: 0,
          missedQuestions: [],
          lastAnalyzed: result.createdAt
        });
      }

      const entry = topicStats.get(key);
      entry.marksAwarded += ans.marksAwarded || 0;
      entry.maxMarks += ans.maxMarks || 1;
      entry.attempts += 1;
      if (!ans.isCorrect) {
        entry.incorrectCount += 1;
        entry.missedQuestions.push(ans.question);
      }
      if (result.createdAt > entry.lastAnalyzed) {
        entry.lastAnalyzed = result.createdAt;
      }
    }
  }

  return Array.from(topicStats.values())
    .map((entry) => {
      const masteryLevel = entry.maxMarks
        ? Math.round((entry.marksAwarded / entry.maxMarks) * 100)
        : 0;
      return {
        topic: entry.topic,
        subject: entry.subject,
        masteryLevel,
        knowledgeStatus: classifyMastery(masteryLevel),
        attempts: entry.attempts,
        incorrectCount: entry.incorrectCount,
        recurringMistake: entry.incorrectCount >= 2,
        sampleMissedQuestion: entry.missedQuestions[entry.missedQuestions.length - 1] || null,
        lastAnalyzed: entry.lastAnalyzed
      };
    })
    .sort((a, b) => a.masteryLevel - b.masteryLevel);
}

/**
 * Agent 4 – Performance Analysis Agent
 * Grades a quiz submission, computes topic-wise breakdown, detects recurring mistakes,
 * and updates cumulative knowledge levels.
 */
export async function evaluateQuizPerformance({ quiz, answersMap, previousResults = [] }) {
  const openItemsToGrade = [];

  for (const q of quiz.questions) {
    const rawUserAnswer = String(answersMap[q.id] ?? '').trim();
    if ((q.type === 'short_answer' || q.type === 'concept') && rawUserAnswer.length > 0) {
      openItemsToGrade.push({
        id: q.id,
        question: q.question,
        correctAnswer: q.correctAnswer,
        userAnswer: rawUserAnswer,
        maxMarks: q.maxMarks
      });
    }
  }

  const aiGrades = await gradeOpenEndedBatch(openItemsToGrade);

  const evaluatedAnswers = [];
  const topicMap = new Map();

  for (const q of quiz.questions) {
    const userAnswer = String(answersMap[q.id] ?? '').trim();
    let isCorrect = false;
    let marksAwarded = 0;
    let feedback = '';

    if (!userAnswer) {
      isCorrect = false;
      marksAwarded = 0;
      feedback = 'No answer submitted.';
    } else if (q.type === 'mcq' || q.type === 'true_false') {
      isCorrect = userAnswer.toLowerCase() === q.correctAnswer.trim().toLowerCase();
      marksAwarded = isCorrect ? q.maxMarks : 0;
      feedback = isCorrect
        ? 'Correct!'
        : `Incorrect. The expected answer is "${q.correctAnswer}".`;
    } else {
      const graded = aiGrades[q.id];
      if (graded) {
        marksAwarded = Math.min(q.maxMarks, Math.max(0, Math.round(Number(graded.marksAwarded) || 0)));
        isCorrect = Boolean(graded.isCorrect ?? marksAwarded >= q.maxMarks * 0.6);
        feedback = String(graded.feedback || '').trim() || (isCorrect ? 'Good conceptual answer!' : 'Needs more detail.');
      } else {
        marksAwarded = 0;
        isCorrect = false;
        feedback = 'Could not evaluate automatically; compare with the reference answer below.';
      }
    }

    evaluatedAnswers.push({
      questionId: q.id,
      type: q.type,
      topic: q.topic,
      question: q.question,
      userAnswer: userAnswer || '(No answer)',
      correctAnswer: q.correctAnswer,
      isCorrect,
      marksAwarded,
      maxMarks: q.maxMarks,
      feedback,
      explanation: q.explanation,
      sourceMaterial: q.sourceMaterial
    });

    const tKey = q.topic;
    if (!topicMap.has(tKey)) {
      topicMap.set(tKey, { topic: q.topic, marksAwarded: 0, maxMarks: 0, correct: 0, total: 0 });
    }
    const tStats = topicMap.get(tKey);
    tStats.marksAwarded += marksAwarded;
    tStats.maxMarks += q.maxMarks;
    tStats.total += 1;
    if (isCorrect) tStats.correct += 1;
  }

  const score = evaluatedAnswers.reduce((sum, a) => sum + a.marksAwarded, 0);
  const totalMarks = quiz.totalMarks || evaluatedAnswers.reduce((sum, a) => sum + a.maxMarks, 0);
  const percentage = totalMarks ? Math.round((score / totalMarks) * 100) : 0;

  const topicBreakdown = Array.from(topicMap.values()).map((t) => {
    const pct = t.maxMarks ? Math.round((t.marksAwarded / t.maxMarks) * 100) : 0;
    return {
      topic: t.topic,
      marksAwarded: t.marksAwarded,
      maxMarks: t.maxMarks,
      correct: t.correct,
      total: t.total,
      percentage: pct,
      status: classifyMastery(pct)
    };
  });

  const now = new Date().toISOString();
  const draftResult = {
    subject: quiz.subject,
    evaluatedAnswers,
    createdAt: now
  };

  const updatedKnowledgeAnalysis = computeKnowledgeAnalysis([...previousResults, draftResult]);

  const recurringMistakes = updatedKnowledgeAnalysis
    .filter((k) => k.recurringMistake || k.knowledgeStatus === 'weak')
    .map((k) => ({
      topic: k.topic,
      subject: k.subject,
      masteryLevel: k.masteryLevel,
      incorrectCount: k.incorrectCount,
      reason: k.recurringMistake
        ? `Missed ${k.incorrectCount} questions across quiz attempts.`
        : `Low accuracy (${k.masteryLevel}%) — needs revision.`
    }));

  return {
    score,
    totalMarks,
    percentage,
    evaluatedAnswers,
    topicBreakdown,
    recurringMistakes,
    updatedKnowledgeAnalysis,
    createdAt: now
  };
}
