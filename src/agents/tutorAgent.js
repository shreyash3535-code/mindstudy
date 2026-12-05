import { getGeminiClient, GEMINI_MODEL } from '../services/geminiClient.js';

const MODE_INSTRUCTIONS = {
  default: 'Answer the question clearly and thoroughly.',
  simple: 'Explain this concept in very simple, beginner-friendly language using an everyday analogy.',
  steps: 'Break down the explanation step by step so it is easy to follow.',
  summarize: 'Provide a concise, well-structured summary of the key points and definitions.',
  examples: 'Provide concrete, practical examples (with short code or worked calculations if relevant).'
};

/**
 * Extracts unique document references and short snippets from Gemini File Search grounding metadata.
 */
function extractGroundingSources(response) {
  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const sourceMap = new Map();

  for (const chunk of chunks) {
    const retrieved = chunk?.retrievedContext;
    if (!retrieved) continue;

    const title = retrieved.title || 'Uploaded Study Material';
    const snippet = (retrieved.text || '').trim().replace(/\s+/g, ' ').slice(0, 220);

    if (!sourceMap.has(title)) {
      sourceMap.set(title, {
        title,
        snippet: snippet ? `${snippet}${retrieved.text?.length > 220 ? '...' : ''}` : ''
      });
    }
  }

  return Array.from(sourceMap.values());
}

/**
 * Agent 2 – AI Tutor Agent
 * Uses Gemini File Search (RAG) over the student's uploaded materials + multi-turn conversation history.
 */
export async function askTutorAgent({
  question,
  subject = 'All',
  mode = 'default',
  history = [],
  fileSearchStoreName = null,
  hasIndexedMaterials = false
}) {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in .env. Add your key and restart the server.');
  }

  const modeHint = MODE_INSTRUCTIONS[mode] || MODE_INSTRUCTIONS.default;
  const subjectHint =
    subject && subject !== 'All'
      ? `Focus primarily on materials related to the subject: "${subject}".`
      : 'Search across all of the student\'s uploaded study materials.';

  const systemInstruction = [
    'You are Agent 2 (MindStudy AI Tutor), a patient, encouraging senior academic tutor.',
    'Always prioritize information retrieved from the student\'s uploaded study materials.',
    'Clearly distinguish what is supported by the student\'s notes from general AI explanations:',
    '- When information comes from their uploaded files, put it under a "**From Your Study Materials**" section.',
    '- When you add extra intuition, analogies, worked examples, or fill gaps not present in their files, put it under a "**General AI Explanation & Examples**" section.',
    '- If no uploaded materials cover the question, state that clearly and then provide a helpful general explanation.',
    subjectHint,
    `Style instruction: ${modeHint}`
  ].join('\n');

  // Convert recent chat history into Gemini multi-turn format
  const recentHistory = history.slice(-10).map((msg) => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.text }]
  }));

  const contents = [
    ...recentHistory,
    {
      role: 'user',
      parts: [{ text: question }]
    }
  ];

  const config = {
    systemInstruction
  };

  if (fileSearchStoreName && hasIndexedMaterials) {
    config.tools = [
      {
        fileSearch: {
          fileSearchStoreNames: [fileSearchStoreName]
        }
      }
    ];
  }

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents,
    config
  });

  const answer = (response.text || '').trim();
  const sources = extractGroundingSources(response);

  return {
    answer: answer || 'I could not generate a response. Please try rephrasing your question.',
    sources,
    usedRag: Boolean(fileSearchStoreName && hasIndexedMaterials),
    groundedInDocs: sources.length > 0
  };
}
