import { Router } from 'express';
import {
  loadUserState,
  saveLearningPathData,
  toggleLearningPathStep
} from '../services/storageRepository.js';
import { generateAdaptiveLearningPath } from '../agents/adaptiveLearningAgent.js';

const router = Router();

function buildPathResponse(store) {
  const steps = store.learningPaths || [];
  const completedCount = steps.filter((s) => s.completionStatus === 'completed').length;
  const totalCount = steps.length;
  const progressPercent = totalCount ? Math.round((completedCount / totalCount) * 100) : 0;

  return {
    ok: true,
    knowledgeGapSummary: store.knowledgeGapSummary || null,
    learningPaths: steps,
    progress: {
      completedCount,
      totalCount,
      progressPercent
    }
  };
}

router.get('/', async (req, res, next) => {
  try {
    let store = await loadUserState(req.authContext);
    if (!store.learningPaths || store.learningPaths.length === 0) {
      const generated = await generateAdaptiveLearningPath({
        knowledgeAnalysis: store.knowledgeAnalysis || [],
        materials: store.materials || [],
        topics: store.topics || []
      });
      await saveLearningPathData(
        req.authContext,
        generated.learningPaths,
        generated.knowledgeGapSummary
      );
      store = {
        ...store,
        learningPaths: generated.learningPaths,
        knowledgeGapSummary: generated.knowledgeGapSummary
      };
    }

    res.json(buildPathResponse(store));
  } catch (err) {
    next(err);
  }
});

router.post('/generate', async (req, res, next) => {
  try {
    const store = await loadUserState(req.authContext);
    const generated = await generateAdaptiveLearningPath({
      knowledgeAnalysis: store.knowledgeAnalysis || [],
      materials: store.materials || [],
      topics: store.topics || []
    });

    await saveLearningPathData(
      req.authContext,
      generated.learningPaths,
      generated.knowledgeGapSummary
    );

    res.json(
      buildPathResponse({
        ...store,
        learningPaths: generated.learningPaths,
        knowledgeGapSummary: generated.knowledgeGapSummary
      })
    );
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const updatedStore = await toggleLearningPathStep(
      req.authContext,
      req.params.id,
      req.body.completionStatus
    );
    if (!updatedStore) {
      return res.status(404).json({ ok: false, error: 'Learning path step not found.' });
    }

    res.json(buildPathResponse(updatedStore));
  } catch (err) {
    next(err);
  }
});

export default router;
