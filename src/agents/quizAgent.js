import { getGeminiClient, GEMINI_MODEL } from '../services/geminiClient.js';

const VALID_TYPES = new Set(['mcq', 'true_false', 'short_answer', 'concept']);

/**
 * Selects the most relevant uploaded materials for the requested subject & topic
 * and packs up to ~22,000 characters of study content for grounded quiz generation.
 */
function buildStudyContext(materials, subject, topic) {
  let pool = materials;

  if (subject && subject !== 'All') {
    const subjectMatches = materials.filter(
      (m) => m.subject.toLowerCase() === subject.toLowerCase()
    );
    if (subjectMatches.length > 0) {
      pool = subjectMatches;
    }
  }

  if (topic && topic !== 'All') {
    const lowerTopic = topic.toLowerCase();
    const topicMatches = pool.filter((m) => {
      const hasTopic = (m.topics || []).some((t) =>
        t.topicName?.toLowerCase().includes(lowerTopic)
      );
      const inText = m.extractedText?.toLowerCase().includes(lowerTopic);
      return hasTopic || inText;
    });
    if (topicMatches.length > 0) {
      pool = topicMatches;
    }
  }

  let totalChars = 0;
  const maxChars = 22000;
  const chunks = [];
  const usedFiles = [];

  for (const mat of pool) {
    if (!mat.extractedText) continue;
    const remaining = maxChars - totalChars;
    if (remaining <= 200) break;

    const slice = mat.extractedText.slice(0, Math.min(8000, remaining));
    chunks.push(
      `=== SOURCE: ${mat.fileName} (Subject: ${mat.subject}) ===\n${slice}`
    );
    totalChars += slice.length;
    usedFiles.push(mat.fileName);
  }

  return { contextText: chunks.join('\n\n'), usedFiles };
}

/**
 * Agent 3 – Quiz Generation Agent
 * Generates structured quizzes grounded in the student's uploaded materials.
 */
export async function generateQuizAgent({
  materials,
  subject = 'All',
  topic = 'All',
  difficulty = 'intermediate',
  questionTypes = ['mcq', 'true_false'],
  count = 5
}) {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in .env.');
  }

  if (!materials || materials.length === 0) {
    throw new Error('Please upload at least one study material in My Materials before generating a quiz.');
  }

  const { contextText, usedFiles } = buildStudyContext(materials, subject, topic);
  if (!contextText) {
    throw new Error('No extracted text found in your uploaded materials.');
  }

  const cleanTypes = questionTypes.filter((t) => VALID_TYPES.has(t));
  const targetTypes = cleanTypes.length > 0 ? cleanTypes : ['mcq'];
  const safeCount = Math.min(10, Math.max(1, Number(count) || 5));

  const prompt = [
    'You are Agent 3 (Quiz Generation Agent) for MindStudy.',
    'Generate an academic quiz strictly grounded in the student\'s study materials below.',
    '',
    `Target Subject: ${subject === 'All' ? 'Based on provided materials' : subject}`,
    `Target Topic: ${topic === 'All' ? 'Key topics from the provided materials' : topic}`,
    `Difficulty Level: ${difficulty}`,
    `Number of Questions: ${safeCount}`,
    `Allowed Question Types: ${targetTypes.join(', ')}`,
    '',
    'Rules for each question type:',
    '- "mcq": Provide exactly 4 clear answer options in "options". "correctAnswer" must match one of the strings in "options" verbatim.',
    '- "true_false": "options" MUST be ["True", "False"]. "correctAnswer" MUST be "True" or "False".',
    '- "short_answer": "options" MUST be []. "correctAnswer" should be a concise 1-2 sentence expected answer.',
    '- "concept": A deeper understanding / why / how question. "options" MUST be []. "correctAnswer" should describe the key conceptual points expected.',
    '- Distribute the requested allowed question types evenly across the questions.',
    '- Tag each question with its specific "topic" (concise 2-4 words) and "sourceMaterial" (exact filename from SOURCE headers).',
    '',
    'Return ONLY valid JSON matching this exact schema:',
    '{',
    '  "quizTitle": "string",',
    '  "questions": [',
    '    {',
    '      "id": "q1",',
    '      "type": "mcq | true_false | short_answer | concept",',
    '      "topic": "string",',
    '      "question": "string",',
    '      "options": ["string"],',
    '      "correctAnswer": "string",',
    '      "explanation": "string (clear explanation of why the answer is correct)",',
    '      "sourceMaterial": "string"',
    '    }',
    '  ]',
    '}',
    '',
    '--- STUDY MATERIALS ---',
    contextText
  ].join('\n');

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json'
    }
  });

  let parsed;
  try {
    parsed = JSON.parse(response.text || '{}');
  } catch {
    throw new Error('Quiz Generation Agent returned invalid JSON. Please try generating again.');
  }

  const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
  if (rawQuestions.length === 0) {
    throw new Error('Could not generate questions from the selected material. Try another topic or upload more notes.');
  }

  const questions = rawQuestions.map((q, idx) => {
    const qType = VALID_TYPES.has(q.type) ? q.type : targetTypes[0];
    let options = Array.isArray(q.options) ? q.options.map(String) : [];
    let correctAnswer = String(q.correctAnswer || '').trim();

    if (qType === 'true_false') {
      options = ['True', 'False'];
      correctAnswer = /^true$/i.test(correctAnswer) ? 'True' : 'False';
    } else if (qType === 'mcq') {
      if (options.length < 2) {
        options = ['Option A', 'Option B', 'Option C', 'Option D'];
      }
      // Ensure correctAnswer matches an option cleanly
      if (!options.includes(correctAnswer)) {
        const fuzzy = options.find((opt) => opt.toLowerCase() === correctAnswer.toLowerCase());
        correctAnswer = fuzzy || options[0];
      }
    } else {
      options = [];
    }

    const maxMarks = qType === 'short_answer' || qType === 'concept' ? 2 : 1;

    return {
      id: q.id || `q${idx + 1}`,
      type: qType,
      topic: String(q.topic || (topic !== 'All' ? topic : 'General Concept')).trim(),
      question: String(q.question || '').trim(),
      options,
      correctAnswer,
      explanation: String(q.explanation || 'Review the referenced study material for details.').trim(),
      sourceMaterial: String(q.sourceMaterial || usedFiles[0] || 'Uploaded Material').trim(),
      maxMarks
    };
  });

  const totalMarks = questions.reduce((sum, q) => sum + q.maxMarks, 0);

  return {
    quizTitle: String(parsed.quizTitle || `${subject === 'All' ? 'Study' : subject} Quiz`).trim(),
    questions,
    totalMarks,
    sourceFiles: usedFiles
  };
}
