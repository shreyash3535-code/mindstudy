import crypto from 'crypto';
import { getGeminiClient, GEMINI_MODEL } from '../services/geminiClient.js';

/**
 * Deterministic fallback path when no quiz has been completed yet or if AI output fails.
 */
function buildDeterministicPath({ knowledgeAnalysis, materials }) {
  const weakOrAvg = knowledgeAnalysis.filter((k) => k.knowledgeStatus !== 'strong');

  if (knowledgeAnalysis.length === 0) {
    const firstMaterial = materials[0]?.fileName || 'your study notes';
    return {
      knowledgeGapSummary: {
        headline: 'Take your first quiz to detect knowledge gaps and prerequisite dependencies.',
        weakTopics: [],
        missingPrerequisites: [],
        revisionAdvice:
          'Upload your study materials in My Materials and complete a short quiz in Quizzes so MindStudy can personalize your roadmap.'
      },
      learningPaths: [
        {
          id: crypto.randomUUID(),
          stepOrder: 1,
          priority: 'high',
          stepType: 'revision',
          subject: materials[0]?.subject || 'General Study',
          topic: 'Material Review',
          title: `Review ${firstMaterial}`,
          recommendation:
            'Use AI Tutor to summarize key concepts from your uploaded study materials.',
          recommendedMaterial: firstMaterial,
          actionType: 'tutor',
          tutorPrompt: 'Summarize the most important concepts and prerequisites from my uploaded notes.',
          completionStatus: 'pending'
        },
        {
          id: crypto.randomUUID(),
          stepOrder: 2,
          priority: 'high',
          stepType: 'assessment',
          subject: materials[0]?.subject || 'General Study',
          topic: 'Baseline Quiz',
          title: 'Take a Diagnostic Quiz',
          recommendation:
            'Attempt a 5-question intermediate quiz to measure your current strengths and weaknesses.',
          recommendedMaterial: firstMaterial,
          actionType: 'quiz',
          tutorPrompt: '',
          completionStatus: 'pending'
        }
      ]
    };
  }

  const paths = [];
  let order = 1;

  for (const item of weakOrAvg) {
    const matchedMat =
      materials.find((m) => m.subject.toLowerCase() === item.subject.toLowerCase())?.fileName ||
      materials[0]?.fileName ||
      'Uploaded Notes';

    paths.push({
      id: crypto.randomUUID(),
      stepOrder: order++,
      priority: item.knowledgeStatus === 'weak' ? 'high' : 'medium',
      stepType: 'revision',
      subject: item.subject,
      topic: item.topic,
      title: `Revise ${item.topic} (${item.masteryLevel}% mastery)`,
      recommendation: `Review core definitions and worked examples for ${item.topic} using your uploaded notes and AI Tutor.`,
      recommendedMaterial: matchedMat,
      actionType: 'tutor',
      tutorPrompt: `Explain ${item.topic} simply step by step with examples.`,
      completionStatus: 'pending'
    });

    paths.push({
      id: crypto.randomUUID(),
      stepOrder: order++,
      priority: item.knowledgeStatus === 'weak' ? 'high' : 'medium',
      stepType: 'practice',
      subject: item.subject,
      topic: item.topic,
      title: `Practice Quiz: ${item.topic}`,
      recommendation: `Take a targeted practice quiz on ${item.topic} to raise mastery above 80%.`,
      recommendedMaterial: matchedMat,
      actionType: 'quiz',
      tutorPrompt: '',
      completionStatus: 'pending'
    });
  }

  if (paths.length === 0) {
    paths.push({
      id: crypto.randomUUID(),
      stepOrder: 1,
      priority: 'low',
      stepType: 'assessment',
      subject: knowledgeAnalysis[0]?.subject || 'General Study',
      topic: 'Advanced Mastery',
      title: 'Challenge Yourself with Advanced Questions',
      recommendation: 'You are scoring above 80% across tested topics! Try an advanced difficulty quiz.',
      recommendedMaterial: materials[0]?.fileName || 'Uploaded Notes',
      actionType: 'quiz',
      tutorPrompt: '',
      completionStatus: 'pending'
    });
  }

  return {
    knowledgeGapSummary: {
      headline:
        weakOrAvg.length > 0
          ? `Detected ${weakOrAvg.length} topic(s) needing revision, starting with ${weakOrAvg[0].topic}.`
          : 'Great job! All tested topics are currently at strong mastery (80%+).',
      weakTopics: weakOrAvg.map((w) => w.topic),
      missingPrerequisites: [],
      revisionAdvice:
        weakOrAvg.length > 0
          ? `Prioritize ${weakOrAvg[0].topic} before moving to advanced topics.`
          : 'Maintain mastery with periodic advanced quizzes.'
    },
    learningPaths: paths.slice(0, 8)
  };
}

/**
 * Agent 5 – Adaptive Learning Agent
 * Detects knowledge gaps, identifies missing prerequisite dependencies,
 * recommends relevant study materials, and generates a prioritized learning path.
 */
export async function generateAdaptiveLearningPath({
  knowledgeAnalysis = [],
  materials = [],
  topics = []
}) {
  if (knowledgeAnalysis.length === 0) {
    return buildDeterministicPath({ knowledgeAnalysis, materials });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return buildDeterministicPath({ knowledgeAnalysis, materials });
  }

  const prompt = [
    'You are Agent 5 (Adaptive Learning Agent) for MindStudy.',
    'Analyze the student\'s quiz performance by topic, detect knowledge gaps, identify missing prerequisite concepts (for example: weakness in Linked Lists may mean missing prerequisite knowledge in Pointers), and create an ordered, actionable personalized learning path.',
    '',
    'Rules:',
    '- Prioritize weak topics (<55% mastery) first, then average topics (55-79%).',
    '- For each weak topic, check if a foundational prerequisite concept should be revised first and include a "prerequisite" step before the topic revision/practice steps.',
    '- Recommend exact uploaded study material filenames when relevant.',
    '- Generate 4 to 7 clear, sequential steps ending with a reassessment quiz.',
    '- Each step must set actionType to "tutor" (for explanations/prerequisites), "materials" (for reading notes), or "quiz" (for practice/reassessment).',
    '- When actionType is "tutor", provide a helpful ready-to-send "tutorPrompt".',
    '',
    'Return ONLY valid JSON matching this schema:',
    '{',
    '  "knowledgeGapSummary": {',
    '    "headline": "string (1 clear sentence summarizing main gap and priority)",',
    '    "weakTopics": ["string"],',
    '    "missingPrerequisites": [',
    '      { "weakTopic": "string", "missingPrerequisite": "string", "reason": "string" }',
    '    ],',
    '    "revisionAdvice": "string (2 sentences of tailored coaching)"',
    '  },',
    '  "learningPaths": [',
    '    {',
    '      "priority": "high | medium | low",',
    '      "stepType": "prerequisite | revision | practice | assessment",',
    '      "subject": "string",',
    '      "topic": "string",',
    '      "title": "string (short imperative step title, e.g., Revise Pointers Fundamentals)",',
    '      "recommendation": "string (why and what to study)",',
    '      "recommendedMaterial": "string",',
    '      "actionType": "tutor | quiz | materials",',
    '      "tutorPrompt": "string"',
    '    }',
    '  ]',
    '}',
    '',
    'Student Topic Mastery (weakest first):',
    JSON.stringify(knowledgeAnalysis, null, 2),
    '',
    'Extracted Course Topics & Prerequisites:',
    JSON.stringify(topics.slice(0, 20), null, 2),
    '',
    'Uploaded Study Materials:',
    JSON.stringify(
      materials.map((m) => ({ fileName: m.fileName, subject: m.subject, summary: m.summary })),
      null,
      2
    )
  ].join('\n');

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json'
      }
    });

    const parsed = JSON.parse(response.text || '{}');
    const rawSteps = Array.isArray(parsed.learningPaths) ? parsed.learningPaths : [];

    if (rawSteps.length === 0) {
      return buildDeterministicPath({ knowledgeAnalysis, materials });
    }

    const learningPaths = rawSteps.slice(0, 8).map((step, idx) => ({
      id: crypto.randomUUID(),
      stepOrder: idx + 1,
      priority: ['high', 'medium', 'low'].includes(step.priority) ? step.priority : 'medium',
      stepType: ['prerequisite', 'revision', 'practice', 'assessment'].includes(step.stepType)
        ? step.stepType
        : 'revision',
      subject: String(step.subject || knowledgeAnalysis[0]?.subject || 'General Study').trim(),
      topic: String(step.topic || 'Core Concept').trim(),
      title: String(step.title || `Study Step ${idx + 1}`).trim(),
      recommendation: String(step.recommendation || '').trim(),
      recommendedMaterial: String(
        step.recommendedMaterial || materials[0]?.fileName || 'Uploaded Study Material'
      ).trim(),
      actionType: ['tutor', 'quiz', 'materials'].includes(step.actionType)
        ? step.actionType
        : 'tutor',
      tutorPrompt: String(step.tutorPrompt || '').trim(),
      completionStatus: 'pending'
    }));

    const summary = parsed.knowledgeGapSummary || {};
    return {
      knowledgeGapSummary: {
        headline: String(
          summary.headline || 'Personalized learning path updated based on your latest performance.'
        ).trim(),
        weakTopics: Array.isArray(summary.weakTopics) ? summary.weakTopics : [],
        missingPrerequisites: Array.isArray(summary.missingPrerequisites)
          ? summary.missingPrerequisites
          : [],
        revisionAdvice: String(summary.revisionAdvice || '').trim()
      },
      learningPaths
    };
  } catch (err) {
    console.error('Agent 5 fallback triggered:', err.message);
    return buildDeterministicPath({ knowledgeAnalysis, materials });
  }
}
