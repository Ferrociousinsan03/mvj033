import crypto from 'crypto';

/**
 * Normalizes question text for duplicate detection: lowercase, collapse
 * whitespace, strip punctuation that doesn't change meaning. This is
 * intentionally conservative — it catches exact-content duplicates and
 * trivial whitespace/case variants, not paraphrases (that's the job of
 * the later AI leak-investigation similarity matching, not this).
 */
export function normalizeQuestionText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.,;:!?'"()]/g, '')
    .trim();
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function hashQuestionText(text: string): string {
  return sha256Hex(normalizeQuestionText(text));
}

export function sha256HexBuffer(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}
