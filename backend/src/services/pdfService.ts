import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { Question } from '../types/models';

/**
 * Renders a generated question paper to PDF bytes. Simple, readable
 * layout: title header, then each question numbered with its marks and
 * (for MCQ) lettered options. No answer key is included in this PDF —
 * this is the paper handed to exam centres, not a scoring key.
 */
export async function renderPaperPdf(params: {
  examTitle: string;
  subjectName: string;
  totalMarks: number;
  version: number;
  questions: Question[];
}): Promise<Uint8Array> {
  const { examTitle, subjectName, totalMarks, version, questions } = params;

  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28; // A4 in points
  const pageHeight = 841.89;
  const margin = 50;
  const lineHeight = 14;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  function ensureSpace(linesNeeded: number) {
    if (y - linesNeeded * lineHeight < margin) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  }

  function wrapText(text: string, maxWidth: number, size: number, usedFont = font): string[] {
    const words = text.split(' ');
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const trial = current ? `${current} ${word}` : word;
      const width = usedFont.widthOfTextAtSize(trial, size);
      if (width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = trial;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function drawLine(text: string, size: number, useFont = font, indent = 0) {
    ensureSpace(1);
    page.drawText(text, { x: margin + indent, y, size, font: useFont, color: rgb(0, 0, 0) });
    y -= lineHeight;
  }

  // Header
  drawLine(examTitle, 16, fontBold);
  drawLine(`Subject: ${subjectName}`, 11);
  drawLine(`Total Marks: ${totalMarks}   |   Version: ${version}   |   Questions: ${questions.length}`, 10);
  y -= lineHeight;
  drawLine('-'.repeat(90), 10);
  y -= lineHeight / 2;

  questions.forEach((q, idx) => {
    const qNumber = `${idx + 1}. [${q.marks} mark${q.marks > 1 ? 's' : ''}]`;
    const qText = `${qNumber} ${q.question_text}`;
    const wrapped = wrapText(qText, pageWidth - margin * 2, 11);
    ensureSpace(wrapped.length + (q.options?.length ?? 0) + 1);
    wrapped.forEach((line, i) => drawLine(line, 11, i === 0 ? fontBold : font));

    if (q.question_type === 'mcq' && q.options) {
      for (const opt of q.options) {
        const optLines = wrapText(`${opt.key}) ${opt.text}`, pageWidth - margin * 2 - 20, 10);
        optLines.forEach((line) => drawLine(line, 10, font, 20));
      }
    }
    y -= lineHeight / 2;
  });

  return pdfDoc.save();
}
