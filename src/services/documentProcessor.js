import fs from 'fs/promises';
import path from 'path';
import * as officeParserMod from 'officeparser';
import { getGeminiClient, GEMINI_MODEL } from './geminiClient.js';

const IMAGE_MIME_MAP = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp'
};

/**
 * Extracts plain text from officeparser across v4/v5/v6+ APIs.
 */
async function parseWithOfficeParser(filePath) {
  let result;
  if (typeof officeParserMod.parseOffice === 'function') {
    result = await officeParserMod.parseOffice(filePath);
  } else if (officeParserMod.OfficeParser?.parseOffice) {
    result = await officeParserMod.OfficeParser.parseOffice(filePath);
  } else if (typeof officeParserMod.parseOfficeAsync === 'function') {
    result = await officeParserMod.parseOfficeAsync(filePath);
  } else if (officeParserMod.default?.parseOfficeAsync) {
    result = await officeParserMod.default.parseOfficeAsync(filePath);
  } else if (officeParserMod.default?.parseOffice) {
    result = await officeParserMod.default.parseOffice(filePath);
  } else {
    throw new Error('Could not find a compatible parseOffice function in officeparser.');
  }

  if (typeof result === 'string') return result.trim();
  if (typeof result?.toText === 'function') return String(result.toText()).trim();
  return String(result || '').trim();
}

/**
 * Uses Gemini multimodal vision to perform OCR on handwritten notes, images, or scanned PDFs.
 */
async function runGeminiOcr(filePath, mimeType) {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'GEMINI_API_KEY is required for OCR on handwritten notes and images. Add it to your .env file.'
    );
  }

  const fileBytes = await fs.readFile(filePath);
  const base64Data = fileBytes.toString('base64');

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [
      {
        inlineData: {
          mimeType,
          data: base64Data
        }
      },
      {
        text: [
          'You are an academic OCR assistant.',
          'Transcribe ALL handwritten and printed text, formulas, bullet points, and diagram labels from this study material accurately.',
          'Preserve headings and structure cleanly as plain text. Do not invent information that is not visible.'
        ].join(' ')
      }
    ]
  });

  return (response.text || '').trim();
}

/**
 * Main document processing entry point.
 * Returns { extractedText, extractionMethod, fileCategory }.
 */
export async function extractDocumentText(filePath, originalName) {
  const ext = path.extname(originalName).toLowerCase();

  // 1. Plain text / Markdown typed notes
  if (ext === '.txt' || ext === '.md') {
    const text = await fs.readFile(filePath, 'utf-8');
    return {
      extractedText: text.trim(),
      extractionMethod: 'Plain text reader',
      fileCategory: 'Typed Notes'
    };
  }

  // 2. Images & handwritten notes (OCR via Gemini Vision)
  if (IMAGE_MIME_MAP[ext]) {
    const text = await runGeminiOcr(filePath, IMAGE_MIME_MAP[ext]);
    return {
      extractedText: text,
      extractionMethod: 'Gemini Vision OCR',
      fileCategory: 'Handwritten / Image Note'
    };
  }

  // 3. PowerPoint (.pptx) & PDF (.pdf)
  if (ext === '.pptx') {
    const text = await parseWithOfficeParser(filePath);
    return {
      extractedText: text,
      extractionMethod: 'OfficeParser (PPTX)',
      fileCategory: 'Presentation'
    };
  }

  if (ext === '.ppt') {
    throw new Error(
      'Legacy .ppt binary format is not supported directly. Please save/export your slides as .pptx or .pdf and upload again.'
    );
  }

  if (ext === '.pdf') {
    let text = '';
    let method = 'OfficeParser (PDF)';
    try {
      text = await parseWithOfficeParser(filePath);
    } catch {
      text = '';
    }

    // If the PDF is scanned (images only) and Gemini is configured, fall back to Gemini OCR
    if (text.length < 40 && getGeminiClient()) {
      text = await runGeminiOcr(filePath, 'application/pdf');
      method = 'Gemini Vision OCR (Scanned PDF)';
    }

    return {
      extractedText: text,
      extractionMethod: method,
      fileCategory: 'PDF Document'
    };
  }

  throw new Error(`Unsupported file extension "${ext}". Supported: PDF, PPTX, TXT, MD, PNG, JPG, WEBP.`);
}
