import { createWorker } from 'tesseract.js';

/**
 * Extracts text from an image buffer (JPG/PNG/etc) using Tesseract OCR.
 * This is the realistic leak-investigation path: a suspected leaked
 * paper is almost always a phone photo of a physical page, not a clean
 * digital PDF.
 */
export async function extractTextFromImage(buffer: Buffer): Promise<string> {
  const worker = await createWorker('eng');
  try {
    const { data } = await worker.recognize(buffer);
    return data.text;
  } finally {
    await worker.terminate();
  }
}

/**
 * Extracts text from a PDF's embedded text layer (digital/exported
 * PDFs). Does NOT perform OCR on scanned/image-only PDFs — if a PDF has
 * no text layer, this returns an empty string and the investigation
 * report notes that OCR on PDF page images is not yet supported in this
 * build (documented limitation, not a silent failure).
 */
export async function extractTextFromPdf(buffer: Buffer): Promise<{ text: string; hadTextLayer: boolean }> {
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    const text = (result.text || '').trim();
    return { text, hadTextLayer: text.length > 0 };
  } finally {
    await parser.destroy();
  }
}

export function detectFileKind(mimetype: string, originalName: string): 'image' | 'pdf' | 'unknown' {
  if (mimetype.startsWith('image/')) return 'image';
  if (mimetype === 'application/pdf' || originalName.toLowerCase().endsWith('.pdf')) return 'pdf';
  return 'unknown';
}
