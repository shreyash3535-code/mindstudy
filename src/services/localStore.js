import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

const DEFAULT_STORE = {
  fileSearchStoreName: null,
  materials: [],
  topics: [],
  tutorHistory: [],
  quizzes: [],
  quizResults: [],
  knowledgeAnalysis: [],
  learningPaths: [],
  knowledgeGapSummary: null
};

/**
 * Ensures data/store.json exists and returns its parsed contents.
 * This acts as temporary persistence until Day 6 when we migrate to Supabase PostgreSQL.
 */
export async function readStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf-8');
    return { ...DEFAULT_STORE, ...JSON.parse(raw) };
  } catch (err) {
    if (err.code === 'ENOENT') {
      await fs.writeFile(STORE_PATH, JSON.stringify(DEFAULT_STORE, null, 2), 'utf-8');
      return { ...DEFAULT_STORE };
    }
    throw err;
  }
}

export async function writeStore(store) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(STORE_PATH, JSON.stringify(store, null, 2), 'utf-8');
  return store;
}
