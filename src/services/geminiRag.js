import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { getGeminiClient } from './geminiClient.js';
import {
  getFileSearchStoreName,
  saveFileSearchStoreName
} from './storageRepository.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const INDEXED_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'mindstudy-indexed')
  : path.resolve(__dirname, '../../uploads/indexed');

/**
 * Gets or creates the persistent Gemini File Search Store for the current user.
 */
export async function getOrCreateFileSearchStore(authContext = null) {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured in .env.');
  }

  const existing = await getFileSearchStoreName(authContext);
  if (existing) {
    return existing;
  }

  const created = await ai.fileSearchStores.create({
    config: {
      displayName: authContext?.user?.id
        ? `mindstudy-${authContext.user.id.slice(0, 8)}`
        : 'mindstudy-knowledge-base'
    }
  });

  await saveFileSearchStoreName(authContext, created.name);
  return created.name;
}

/**
 * Indexes extracted academic text into Gemini File Search so AI Tutor
 * can retrieve grounded passages from it.
 */
export async function indexMaterialInFileSearch({
  materialId,
  fileName,
  subject,
  topics,
  extractedText,
  authContext = null
}) {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      indexed: false,
      fileSearchStoreName: null,
      geminiFileReference: null,
      reason: 'GEMINI_API_KEY not configured yet'
    };
  }

  const fileSearchStoreName = await getOrCreateFileSearchStore(authContext);

  await fs.mkdir(INDEXED_DIR, { recursive: true });
  const knowledgeFilePath = path.join(INDEXED_DIR, `${materialId}.txt`);
  const topicNames = (topics || []).map((t) => t.topicName).filter(Boolean).join(', ');
  const contentWithHeader = [
    `Document: ${fileName}`,
    `Subject: ${subject}`,
    topicNames ? `Topics: ${topicNames}` : '',
    '---',
    extractedText
  ]
    .filter(Boolean)
    .join('\n');

  await fs.writeFile(knowledgeFilePath, contentWithHeader, 'utf-8');

  let operation = await ai.fileSearchStores.uploadToFileSearchStore({
    file: knowledgeFilePath,
    fileSearchStoreName,
    config: {
      displayName: `${subject} — ${fileName}`,
      mimeType: 'text/plain'
    }
  });

  const startedAt = Date.now();
  while (!operation.done) {
    if (Date.now() - startedAt > 60000) {
      throw new Error('Timed out while waiting for Gemini File Search indexing.');
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
    operation = await ai.operations.get({ operation });
  }

  if (operation.error) {
    throw new Error(operation.error.message || 'Gemini File Search indexing failed.');
  }

  return {
    indexed: true,
    fileSearchStoreName,
    geminiFileReference: operation.response?.documentName || operation.name || fileSearchStoreName
  };
}
