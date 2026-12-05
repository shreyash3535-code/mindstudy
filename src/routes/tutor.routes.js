import { Router } from 'express';
import crypto from 'crypto';

import {
  loadUserState,
  updateMaterialIndexStatus,
  appendTutorMessages,
  clearTutorMessages
} from '../services/storageRepository.js';
import { indexMaterialInFileSearch } from '../services/geminiRag.js';
import { isGeminiConfigured } from '../services/geminiClient.js';
import { askTutorAgent } from '../agents/tutorAgent.js';

const router = Router();

async function syncUnindexedMaterials(authContext, store) {
  if (!isGeminiConfigured()) return store;

  let changed = false;
  for (const mat of store.materials) {
    if (mat.uploadStatus !== 'indexed' && mat.extractedText) {
      try {
        const rag = await indexMaterialInFileSearch({
          materialId: mat.id,
          fileName: mat.fileName,
          subject: mat.subject,
          topics: mat.topics,
          extractedText: mat.extractedText,
          authContext
        });
        if (rag.indexed) {
          mat.uploadStatus = 'indexed';
          mat.geminiFileReference = rag.geminiFileReference;
          mat.statusMessage = 'Indexed in Gemini File Search';
          await updateMaterialIndexStatus(authContext, mat);
          changed = true;
        }
      } catch (err) {
        console.error(`Auto-index skipped for ${mat.fileName}:`, err.message);
      }
    }
  }

  return changed ? loadUserState(authContext) : store;
}

router.get('/history', async (req, res, next) => {
  try {
    const store = await loadUserState(req.authContext);
    const subjects = [...new Set(store.materials.map((m) => m.subject))].sort();
    const indexedCount = store.materials.filter((m) => m.uploadStatus === 'indexed').length;

    res.json({
      ok: true,
      history: store.tutorHistory || [],
      subjects,
      indexedCount,
      totalMaterials: store.materials.length
    });
  } catch (err) {
    next(err);
  }
});

router.post('/ask', async (req, res, next) => {
  try {
    const question = req.body.question?.trim();
    const subject = req.body.subject?.trim() || 'All';
    const mode = req.body.mode?.trim() || 'default';

    if (!question) {
      return res.status(400).json({ ok: false, error: 'Please enter a question for your AI Tutor.' });
    }

    let store = await loadUserState(req.authContext);
    store = await syncUnindexedMaterials(req.authContext, store);

    const indexedCount = store.materials.filter((m) => m.uploadStatus === 'indexed').length;
    const previousHistory = store.tutorHistory || [];

    const result = await askTutorAgent({
      question,
      subject,
      mode,
      history: previousHistory,
      fileSearchStoreName: store.fileSearchStoreName,
      hasIndexedMaterials: indexedCount > 0
    });

    const userMsg = {
      id: crypto.randomUUID(),
      role: 'user',
      text: question,
      subject,
      mode,
      createdAt: new Date().toISOString()
    };

    const assistantMsg = {
      id: crypto.randomUUID(),
      role: 'assistant',
      text: result.answer,
      sources: result.sources,
      usedRag: result.usedRag,
      groundedInDocs: result.groundedInDocs,
      subject,
      mode,
      createdAt: new Date().toISOString()
    };

    await appendTutorMessages(req.authContext, userMsg, assistantMsg);

    res.json({
      ok: true,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      indexedCount,
      totalMaterials: store.materials.length
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/history', async (req, res, next) => {
  try {
    await clearTutorMessages(req.authContext);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
