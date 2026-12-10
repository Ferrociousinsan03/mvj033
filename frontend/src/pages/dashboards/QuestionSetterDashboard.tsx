import React, { useEffect, useState } from 'react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { api } from '../../lib/api';
import { Subject, Question } from '../../types/models';

export function QuestionSetterDashboard() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedTopicId, setSelectedTopicId] = useState<string>('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [form, setForm] = useState({
    question_text: '',
    difficulty: 'medium',
    marks: 1,
    optA: '',
    optB: '',
    optC: '',
    optD: '',
    correct_answer: 'A',
  });

  useEffect(() => {
    api<{ subjects: Subject[] }>('/subjects')
      .then((data) => {
        setSubjects(data.subjects);
        const firstTopic = data.subjects[0]?.topics[0];
        if (firstTopic) setSelectedTopicId(firstTopic.id);
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!selectedTopicId) return;
    setLoading(true);
    api<{ questions: Question[] }>(`/questions?topic_id=${selectedTopicId}`)
      .then((data) => setQuestions(data.questions))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [selectedTopicId]);

  function resetForm() {
    setForm({
      question_text: '',
      difficulty: 'medium',
      marks: 1,
      optA: '',
      optB: '',
      optC: '',
      optD: '',
      correct_answer: 'A',
    });
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const options = [
        { key: 'A', text: form.optA },
        { key: 'B', text: form.optB },
        { key: 'C', text: form.optC },
        { key: 'D', text: form.optD },
      ].filter((o) => o.text.trim() !== '');

      const created = await api<{ question: Question }>('/questions', {
        method: 'POST',
        body: JSON.stringify({
          topic_id: selectedTopicId,
          question_text: form.question_text,
          question_type: options.length > 0 ? 'mcq' : 'short_answer',
          difficulty: form.difficulty,
          options: options.length > 0 ? options : null,
          correct_answer: form.correct_answer,
          marks: Number(form.marks),
        }),
      });
      setQuestions((prev) => [created.question, ...prev]);
      setNotice('Question added.');
      resetForm();
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      await api(`/questions/${id}`, { method: 'DELETE' });
      setQuestions((prev) => prev.filter((q) => q.id !== id));
    } catch (e: any) {
      setError(e.message);
    }
  }

  const allTopics = subjects.flatMap((s) => s.topics.map((t) => ({ ...t, subjectName: s.name })));

  return (
    <DashboardLayout title="Question Setter">
      <div className="mx-auto max-w-5xl space-y-6">
        {error && (
          <div className="rounded-md border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-md border border-emerald-800 bg-emerald-950 px-3 py-2 text-sm text-emerald-300">
            {notice}
          </div>
        )}

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <label className="mb-2 block text-sm text-slate-400">Topic</label>
          <select
            value={selectedTopicId}
            onChange={(e) => setSelectedTopicId(e.target.value)}
            className="w-full rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-white"
          >
            {allTopics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.subjectName} — {t.name}
              </option>
            ))}
          </select>
        </div>

        <form onSubmit={handleCreate} className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h3 className="text-sm font-semibold text-white">Add a question</h3>
          <textarea
            required
            value={form.question_text}
            onChange={(e) => setForm({ ...form, question_text: e.target.value })}
            placeholder="Question text"
            rows={2}
            className="w-full rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-white outline-none focus:border-blue-500"
          />
          <div className="grid grid-cols-2 gap-2">
            {(['optA', 'optB', 'optC', 'optD'] as const).map((key, i) => (
              <input
                key={key}
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                placeholder={`Option ${String.fromCharCode(65 + i)} (optional)`}
                className="rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
              />
            ))}
          </div>
          <div className="flex gap-3">
            <select
              value={form.difficulty}
              onChange={(e) => setForm({ ...form, difficulty: e.target.value })}
              className="rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white"
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
            <select
              value={form.correct_answer}
              onChange={(e) => setForm({ ...form, correct_answer: e.target.value })}
              className="rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white"
            >
              <option value="A">Correct: A</option>
              <option value="B">Correct: B</option>
              <option value="C">Correct: C</option>
              <option value="D">Correct: D</option>
            </select>
            <input
              type="number"
              min={1}
              value={form.marks}
              onChange={(e) => setForm({ ...form, marks: Number(e.target.value) })}
              className="w-24 rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white"
            />
            <button
              type="submit"
              className="ml-auto rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-500"
            >
              Add question
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h3 className="mb-3 text-sm font-semibold text-white">
            Questions in this topic {loading && <span className="text-slate-500">(loading…)</span>}
          </h3>
          <div className="space-y-2">
            {questions.length === 0 && !loading && (
              <p className="text-sm text-slate-500">No questions yet in this topic.</p>
            )}
            {questions.map((q) => (
              <div
                key={q.id}
                className="flex items-start justify-between gap-4 rounded-md border border-slate-800 bg-slate-950 p-3"
              >
                <div>
                  <p className="text-sm text-slate-200">{q.question_text}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {q.difficulty} · {q.marks} mark(s) · v{q.version}
                    {q.options && ` · ${q.options.length} options`}
                  </p>
                </div>
                <button
                  onClick={() => handleDelete(q.id)}
                  className="shrink-0 rounded-md border border-red-900 px-2 py-1 text-xs text-red-400 transition hover:bg-red-950"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
