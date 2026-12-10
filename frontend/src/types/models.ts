export interface Topic {
  id: string;
  subject_id: string;
  name: string;
}

export interface Subject {
  id: string;
  name: string;
  topics: Topic[];
}

export interface QuestionOption {
  key: string;
  text: string;
}

export interface Question {
  id: string;
  topic_id: string;
  question_text: string;
  question_type: 'mcq' | 'short_answer' | 'long_answer' | 'true_false' | 'numerical';
  difficulty: 'easy' | 'medium' | 'hard';
  options: QuestionOption[] | null;
  correct_answer: string | null;
  marks: number;
  version: number;
  is_active: boolean;
  created_at: string;
}

export interface Exam {
  id: string;
  title: string;
  subject_id: string;
  status: string;
  scheduled_release_at: string | null;
  created_at: string;
  subjects?: { name: string };
}

export interface Paper {
  id: string;
  exam_id: string;
  version: number;
  question_ids: string[];
  total_marks: number;
  sha256_hash: string | null;
  status: string;
  created_at: string;
}

export interface ExamCentre {
  id: string;
  name: string;
  centre_code: string;
  address: string | null;
}

export interface Distribution {
  id: string;
  paper_id: string;
  centre_id: string;
  assigned_at: string;
  downloaded_at: string | null;
  download_count: number;
  papers: {
    id: string;
    version: number;
    total_marks: number;
    sha256_hash: string | null;
    exam_id: string;
    exams: { title: string; scheduled_release_at: string | null; status: string };
  };
}
