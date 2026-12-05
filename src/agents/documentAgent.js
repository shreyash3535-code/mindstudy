import { getGeminiClient, GEMINI_MODEL } from '../services/geminiClient.js';

/**
 * Agent 1 – Document Understanding Agent
 * Analyzes extracted study material text and returns structured JSON containing:
 * - detected subject
 * - concise summary
 * - topics (with difficulty, prerequisite topics, and key concepts)
 */
export async function analyzeDocumentContent({ text, fileName, userSubject }) {
  const ai = getGeminiClient();

  // Safe fallback if GEMINI_API_KEY is not configured yet
  if (!ai) {
    return {
      subject: userSubject || 'General Study',
      summary: 'Text extracted locally. Add GEMINI_API_KEY in .env to enable AI topic detection and Gemini File Search indexing.',
      topics: [
        {
          topicName: fileName.replace(/\.[^.]+$/, ''),
          difficulty: 'intermediate',
          prerequisites: [],
          keyConcepts: []
        }
      ],
      analyzedByAi: false
    };
  }

  const trimmedText = text.slice(0, 25000);
  const prompt = [
    'You are Agent 1 (Document Understanding Agent) for MindStudy.',
    'Analyze the following academic study material and return ONLY valid JSON matching this exact structure:',
    '{',
    '  "subject": "string (e.g., Data Structures, Biology, Calculus)",',
    '  "summary": "string (2-3 clear sentences summarizing what this material covers)",',
    '  "topics": [',
    '    {',
    '      "topicName": "string",',
    '      "difficulty": "beginner | intermediate | advanced",',
    '      "prerequisites": ["string"],',
    '      "keyConcepts": ["string"]',
    '    }',
    '  ]',
    '}',
    '',
    userSubject ? `Student-provided subject hint: "${userSubject}". Use this unless clearly inappropriate.` : '',
    `File name: "${fileName}"`,
    '--- STUDY MATERIAL TEXT ---',
    trimmedText
  ].join('\n');

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json'
    }
  });

  try {
    const parsed = JSON.parse(response.text || '{}');
    return {
      subject: (userSubject || parsed.subject || 'General Study').trim(),
      summary: parsed.summary || 'Study material analyzed successfully.',
      topics: Array.isArray(parsed.topics) ? parsed.topics.slice(0, 8) : [],
      analyzedByAi: true
    };
  } catch {
    return {
      subject: userSubject || 'General Study',
      summary: 'Study material processed.',
      topics: [],
      analyzedByAi: true
    };
  }
}
