export type QuestionType = 'mcq' | 'short_answer' | 'long_answer' | 'true_false' | 'numerical';
export type QuestionDifficulty = 'easy' | 'medium' | 'hard';

export interface QuestionOption {
  key: string;
  text: string;
}

export interface Question {
  id: string;
  topic_id: string;
  question_text: string;
  question_type: QuestionType;
  difficulty: QuestionDifficulty;
  options: QuestionOption[] | null;
  correct_answer: string | null;
  marks: number;
  created_by: string | null;
  content_hash: string;
  version: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Subject {
  id: string;
  name: string;
}

export interface Topic {
  id: string;
  subject_id: string;
  name: string;
}
