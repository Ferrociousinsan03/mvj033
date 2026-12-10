import { supabaseAdmin } from '../lib/supabase';
import { hashQuestionText, normalizeQuestionText } from './hashService';

export interface MatchCandidate {
  matched_question_id: string;
  match_type: 'exact' | 'partial' | 'similar';
  similarity_score: number;
  extracted_snippet: string;
}

/**
 * Splits raw OCR/extracted text into candidate question chunks. OCR
 * output is noisy (line breaks mid-sentence, stray characters), so this
 * is intentionally forgiving: split on blank lines and on lines that
 * look like a new numbered question (e.g. "12.", "Q12", "12)"), then
 * drop chunks too short to be a real question.
 */
export function splitIntoCandidateChunks(rawText: string): string[] {
  const normalizedNewlines = rawText.replace(/\r\n/g, '\n');
  const roughSplits = normalizedNewlines.split(/\n\s*\n/); // blank-line paragraphs

  const chunks: string[] = [];
  for (const block of roughSplits) {
    // Within a block, also split on "12." / "Q12" / "12)" style markers
    // in case OCR ran several questions together without blank lines.
    const subParts = block.split(/(?=^\s*(?:q\.?\s*)?\d{1,3}[.)]\s)/gim);
    for (const part of subParts) {
      // Strip leading question numbering ("1.", "Q12)", "12)") so the
      // chunk's fingerprint matches the bank question text exactly.
      const cleaned = part
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^(?:q\.?\s*)?\d{1,3}[.)]\s*/i, '');
      if (cleaned.length >= 15) chunks.push(cleaned);
    }
  }
  return chunks;
}

/**
 * Levenshtein-based similarity in [0,1], 1 = identical. Used for the
 * partial/similar match tiers after exact-hash matching has already
 * been tried and failed. O(n*m) — fine for question-length strings
 * (tens to a few hundred chars), not for whole documents.
 */
function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const aLen = a.length;
  const bLen = b.length;
  if (aLen === 0 || bLen === 0) return 0;

  const dp: number[] = new Array(bLen + 1);
  for (let j = 0; j <= bLen; j++) dp[j] = j;

  for (let i = 1; i <= aLen; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= bLen; j++) {
      const temp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = temp;
    }
  }

  const distance = dp[bLen];
  return 1 - distance / Math.max(aLen, bLen);
}

const SIMILAR_THRESHOLD = 0.6;
const PARTIAL_THRESHOLD = 0.85;

/**
 * For one extracted chunk, finds the best matching question(s) in the
 * active question bank. Tries exact hash match first (fast, O(1) via
 * index); only falls back to pairwise similarity scanning if no exact
 * hash hit, and only against questions sharing enough length overlap to
 * be worth comparing (cheap pre-filter before the O(n*m) Levenshtein).
 */
export async function findMatchesForChunk(chunk: string): Promise<MatchCandidate[]> {
  const normalizedChunk = normalizeQuestionText(chunk);
  const chunkHash = hashQuestionText(chunk);

  const { data: exactMatches } = await supabaseAdmin
    .from('questions')
    .select('id, question_text')
    .eq('content_hash', chunkHash)
    .eq('is_active', true);

  if (exactMatches && exactMatches.length > 0) {
    return exactMatches.map((q) => ({
      matched_question_id: q.id,
      match_type: 'exact' as const,
      similarity_score: 1,
      extracted_snippet: chunk.slice(0, 300),
    }));
  }

  // No exact hit -- scan active questions for partial/similar matches.
  // For a hackathon-scale question bank (hundreds, not millions) a full
  // scan is fine; documented as a known scaling limitation.
  const { data: allQuestions } = await supabaseAdmin
    .from('questions')
    .select('id, question_text')
    .eq('is_active', true);

  const candidates: MatchCandidate[] = [];
  for (const q of allQuestions ?? []) {
    const normalizedQ = normalizeQuestionText(q.question_text);
    // Cheap length pre-filter: skip pairs too different in length to
    // plausibly reach the similarity threshold, before paying for the
    // full Levenshtein computation.
    const lengthRatio =
      Math.min(normalizedChunk.length, normalizedQ.length) /
      Math.max(normalizedChunk.length, normalizedQ.length || 1);
    if (lengthRatio < SIMILAR_THRESHOLD) continue;

    const score = similarity(normalizedChunk, normalizedQ);
    if (score >= SIMILAR_THRESHOLD) {
      candidates.push({
        matched_question_id: q.id,
        match_type: score >= PARTIAL_THRESHOLD ? 'partial' : 'similar',
        similarity_score: Math.round(score * 10000) / 10000,
        extracted_snippet: chunk.slice(0, 300),
      });
    }
  }

  // Keep only the best few matches per chunk to avoid report noise.
  return candidates.sort((a, b) => b.similarity_score - a.similarity_score).slice(0, 3);
}

/**
 * Given all matches found across every chunk of a document, identifies
 * which generated papers and question setters are implicated, for the
 * "potential source papers / relevant question-setter records" part of
 * the report. Presented as leads, never as proof.
 */
export async function identifyPotentialSources(matchedQuestionIds: string[]) {
  if (matchedQuestionIds.length === 0) {
    return { papers: [], setters: [] };
  }

  const { data: papers } = await supabaseAdmin
    .from('papers')
    .select('id, version, exam_id, exams(title), question_ids')
    .overlaps('question_ids', matchedQuestionIds);

  const { data: questions } = await supabaseAdmin
    .from('questions')
    .select('id, created_by, profiles(full_name, email)')
    .in('id', matchedQuestionIds);

  const setterMap = new Map<string, { id: string; full_name: string; email: string; matched_question_count: number }>();
  for (const q of questions ?? []) {
    const setter = (q as any).profiles;
    if (!q.created_by || !setter) continue;
    const existing = setterMap.get(q.created_by);
    if (existing) {
      existing.matched_question_count += 1;
    } else {
      setterMap.set(q.created_by, {
        id: q.created_by,
        full_name: setter.full_name,
        email: setter.email,
        matched_question_count: 1,
      });
    }
  }

  return {
    papers: (papers ?? []).map((p) => ({
      paper_id: p.id,
      version: p.version,
      exam_title: (p as any).exams?.title ?? 'Unknown exam',
      matched_question_count: (p.question_ids ?? []).filter((id: string) => matchedQuestionIds.includes(id)).length,
    })),
    setters: Array.from(setterMap.values()),
  };
}
