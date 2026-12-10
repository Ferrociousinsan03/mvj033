import { supabaseAdmin } from '../lib/supabase';
import { Question } from '../types/models';

export const DEFAULT_QUESTIONS_PER_TOPIC = 9;
export const DEFAULT_TOPIC_COUNT = 10;
export const DEFAULT_TOTAL_QUESTIONS = DEFAULT_TOPIC_COUNT * DEFAULT_QUESTIONS_PER_TOPIC; // 90

export class PaperGenerationError extends Error {}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Picks questions for a paper under the default configuration: exactly
 * DEFAULT_QUESTIONS_PER_TOPIC questions from each of DEFAULT_TOPIC_COUNT
 * topics belonging to the exam's subject, drawn randomly from the
 * active question bank. Fails loudly (no silent short-paper) if any
 * topic doesn't have enough questions, or the subject doesn't have
 * enough topics — this must never produce an under-spec paper.
 */
export async function selectQuestionsForPaper(subjectId: string): Promise<Question[]> {
  const { data: topics, error: topicError } = await supabaseAdmin
    .from('topics')
    .select('id, name')
    .eq('subject_id', subjectId)
    .order('created_at', { ascending: true })
    .limit(DEFAULT_TOPIC_COUNT);

  if (topicError) throw new PaperGenerationError(topicError.message);
  if (!topics || topics.length < DEFAULT_TOPIC_COUNT) {
    throw new PaperGenerationError(
      `Subject needs at least ${DEFAULT_TOPIC_COUNT} topics to generate a paper (found ${topics?.length ?? 0})`
    );
  }

  const selected: Question[] = [];

  for (const topic of topics) {
    const { data: questions, error: qError } = await supabaseAdmin
      .from('questions')
      .select('*')
      .eq('topic_id', topic.id)
      .eq('is_active', true);

    if (qError) throw new PaperGenerationError(qError.message);
    if (!questions || questions.length < DEFAULT_QUESTIONS_PER_TOPIC) {
      throw new PaperGenerationError(
        `Topic "${topic.name}" needs at least ${DEFAULT_QUESTIONS_PER_TOPIC} questions to generate a paper (found ${questions?.length ?? 0})`
      );
    }

    const picked = shuffle(questions).slice(0, DEFAULT_QUESTIONS_PER_TOPIC);
    selected.push(...(picked as Question[]));
  }

  return selected;
}

export function calculateTotalMarks(questions: Question[]): number {
  return questions.reduce((sum, q) => sum + (q.marks ?? 1), 0);
}
