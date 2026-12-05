import { Router } from 'express';
import multer from 'multer';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

import {
  loadUserState,
  saveNewMaterial,
  deleteMaterialRecord
} from '../services/storageRepository.js';
import { extractDocumentText } from '../services/documentProcessor.js';
import { analyzeDocumentContent } from '../agents/documentAgent.js';
import { indexMaterialInFileSearch } from '../services/geminiRag.js';

const router = Router();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RAW_UPLOADS_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'mindstudy-raw')
  : path.resolve(__dirname, '../../uploads/raw');

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.pptx',
  '.ppt',
  '.txt',
  '.md',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp'
]);

const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    try {
      await fs.mkdir(RAW_UPLOADS_DIR, { recursive: true });
      cb(null, RAW_UPLOADS_DIR);
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${safeName}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return cb(
        new Error(`Unsupported file type "${ext}". Allowed: PDF, PPTX, TXT, MD, PNG, JPG, WEBP.`)
      );
    }
    cb(null, true);
  }
});

async function processAndSaveMaterial({
  authContext,
  fileName,
  fileType,
  fileCategory,
  extractionMethod,
  extractedText,
  userSubject,
  localFilePath = null
}) {
  if (!extractedText || extractedText.trim().length < 10) {
    throw new Error('Could not extract meaningful text from this material. Please check the file and try again.');
  }

  const materialId = crypto.randomUUID();

  const analysis = await analyzeDocumentContent({
    text: extractedText,
    fileName,
    userSubject
  });

  let ragResult = { indexed: false, geminiFileReference: null, reason: 'Skipped' };
  let uploadStatus = 'extracted_only';

  try {
    ragResult = await indexMaterialInFileSearch({
      materialId,
      fileName,
      subject: analysis.subject,
      topics: analysis.topics,
      extractedText,
      authContext
    });
    uploadStatus = ragResult.indexed ? 'indexed' : 'extracted_local';
  } catch (ragErr) {
    console.error('Gemini File Search indexing warning:', ragErr.message);
    uploadStatus = 'index_failed';
    ragResult = { indexed: false, geminiFileReference: null, reason: ragErr.message };
  }

  const materialRecord = {
    id: materialId,
    fileName,
    fileType,
    fileCategory,
    extractionMethod,
    subject: analysis.subject,
    summary: analysis.summary,
    topics: analysis.topics,
    extractedText,
    characterCount: extractedText.length,
    geminiFileReference: ragResult.geminiFileReference,
    uploadStatus,
    statusMessage: ragResult.indexed
      ? 'Indexed in Gemini File Search'
      : ragResult.reason || 'Extracted locally',
    localFilePath,
    createdAt: new Date().toISOString()
  };

  await saveNewMaterial(authContext, materialRecord);
  return materialRecord;
}

router.get('/', async (req, res, next) => {
  try {
    const store = await loadUserState(req.authContext);
    const subjectFilter = req.query.subject?.trim();

    const subjects = [...new Set(store.materials.map((m) => m.subject))].sort();
    let materials = store.materials;

    if (subjectFilter && subjectFilter !== 'All') {
      materials = materials.filter(
        (m) => m.subject.toLowerCase() === subjectFilter.toLowerCase()
      );
    }

    const items = materials.map(({ extractedText, localFilePath, ...rest }) => rest);

    res.json({
      ok: true,
      subjects,
      totalCount: store.materials.length,
      materials: items
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const store = await loadUserState(req.authContext);
    const material = store.materials.find((m) => m.id === req.params.id);
    if (!material) {
      return res.status(404).json({ ok: false, error: 'Material not found.' });
    }
    const { localFilePath, ...safeMaterial } = material;
    res.json({ ok: true, material: safeMaterial });
  } catch (err) {
    next(err);
  }
});

router.post('/upload', upload.single('file'), async (req, res, next) => {
  const uploadedFile = req.file;
  if (!uploadedFile) {
    return res.status(400).json({ ok: false, error: 'Please select a file to upload.' });
  }

  try {
    const userSubject = req.body.subject?.trim() || '';
    const { extractedText, extractionMethod, fileCategory } = await extractDocumentText(
      uploadedFile.path,
      uploadedFile.originalname
    );

    const material = await processAndSaveMaterial({
      authContext: req.authContext,
      fileName: uploadedFile.originalname,
      fileType: path.extname(uploadedFile.originalname).toLowerCase().replace('.', '') || 'file',
      fileCategory,
      extractionMethod,
      extractedText,
      userSubject,
      localFilePath: uploadedFile.path
    });

    const { extractedText: _omit, localFilePath: _path, ...safeMaterial } = material;
    res.status(201).json({ ok: true, material: safeMaterial });
  } catch (err) {
    await fs.unlink(uploadedFile.path).catch(() => {});
    next(err);
  }
});

router.post('/notes', async (req, res, next) => {
  try {
    const title = req.body.title?.trim();
    const subject = req.body.subject?.trim() || '';
    const content = req.body.content?.trim();

    if (!title || !content) {
      return res.status(400).json({
        ok: false,
        error: 'Both note title and note content are required.'
      });
    }

    const material = await processAndSaveMaterial({
      authContext: req.authContext,
      fileName: `${title}.txt`,
      fileType: 'note',
      fileCategory: 'Typed Notes',
      extractionMethod: 'Direct Note Input',
      extractedText: content,
      userSubject: subject
    });

    const { extractedText: _omit, localFilePath: _path, ...safeMaterial } = material;
    res.status(201).json({ ok: true, material: safeMaterial });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const removed = await deleteMaterialRecord(req.authContext, req.params.id);
    if (!removed) {
      return res.status(404).json({ ok: false, error: 'Material not found.' });
    }

    if (removed.localFilePath) {
      await fs.unlink(removed.localFilePath).catch(() => {});
    }
    const indexedTxt = process.env.VERCEL
      ? path.join(os.tmpdir(), 'mindstudy-indexed', `${removed.id}.txt`)
      : path.resolve(__dirname, '../../uploads/indexed', `${removed.id}.txt`);
    await fs.unlink(indexedTxt).catch(() => {});

    res.json({ ok: true, deletedId: removed.id });
  } catch (err) {
    next(err);
  }
});

export default router;
