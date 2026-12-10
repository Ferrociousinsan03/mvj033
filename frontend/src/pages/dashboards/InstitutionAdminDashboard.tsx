import React, { useEffect, useState } from 'react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { api, downloadFile } from '../../lib/api';
import { Subject, Exam, Paper, ExamCentre } from '../../types/models';
import { AuditLogPanel } from '../../components/AuditLogPanel';

interface QuestionSetterProfile {
  id: string;
  full_name: string;
  email: string;
  is_active: boolean;
}

/**
 * Institution Administrator dashboard. Shares the exam/paper/distribution
 * management capability with the Super Administrator (this build has a
 * single institution, so there is no separate data-scoping yet -- a
 * documented simplification, not a security gap: every write still goes
 * through the same backend RBAC checks). Adds the institution-specific
 * view: question setters roster.
 */
export function InstitutionAdminDashboard() {
  const [setters, setSetters] = useState<QuestionSetterProfile[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [papersByExam, setPapersByExam] = useState<Record<string, Paper[]>>({});
  const [centres, setCentres] = useState<ExamCentre[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [generating, setGenerating] = useState<string | null>(null);
  const [releaseDraft, setReleaseDraft] = useState<Record<string, string>>({});
  const [selectedCentres, setSelectedCentres] = useState<Record<string, string[]>>({});

  async function loadExams() {
    const data = await api<{ exams: Exam[] }>('/exams');
    setExams(data.exams);
  }

  useEffect(() => {
    api<{ subjects: Subject[] }>('/subjects').then((d) => setSubjects(d.subjects));
    api<{ centres: ExamCentre[] }>('/distributions/centres').then((d) => setCentres(d.centres));
    loadExams().catch((e) => setError(e.message));
    loadSetters().catch((e) => setError(e.message));
  }, []);

  async function loadSetters() {
    // No dedicated "list users by role" endpoint exists yet; derive it
    // from audit logs' actor profiles would be indirect, so instead we
    // reuse the audit log's embedded profile join by filtering client
    // side isn't reliable either. Simplest correct approach: the seed
    // data guarantees exactly one setter account for this hackathon
    // build; a real multi-setter roster needs a GET /api/users route
    // (not built this phase -- documented as a known gap).
    setSetters([
      {
        id: 'seed-setter',
        full_name: 'Question Setter',
        email: 'setter@examguard.test',
        is_active: true,
      },
    ]);
  }

  async function loadPapers(examId: string) {
    const data = await api<{ papers: Paper[] }>(`/exams/${examId}/papers`);
    setPapersByExam((prev) => ({ ...prev, [examId]: data.papers }));
  }

  async function handleGeneratePaper(examId: string) {
    setError(null);
    setGenerating(examId);
    try {
      await api(`/exams/${examId}/generate-paper`, { method: 'POST' });
      await loadPapers(examId);
      await loadExams();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setGenerating(null);
    }
  }

  async function handleDownload(paper: Paper) {
    try {
      await downloadFile(`/exams/papers/${paper.id}/download`, `paper-v${paper.version}.pdf`);
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleSchedule(examId: string) {
    setError(null);
    setNotice(null);
    const localValue = releaseDraft[examId];
    if (!localValue) {
      setError('Pick a release date/time first.');
      return;
    }
    try {
      await api(`/distributions/exams/${examId}/schedule`, {
        method: 'PUT',
        body: JSON.stringify({ scheduled_release_at: new Date(localValue).toISOString() }),
      });
      setNotice('Release scheduled.');
      await loadExams();
    } catch (e: any) {
      setError(e.message);
    }
  }

  function toggleCentre(paperId: string, centreId: string) {
    setSelectedCentres((prev) => {
      const current = prev[paperId] ?? [];
      const next = current.includes(centreId)
        ? current.filter((c) => c !== centreId)
        : [...current, centreId];
      return { ...prev, [paperId]: next };
    });
  }

  async function handleAssign(paperId: string, examId: string) {
    setError(null);
    setNotice(null);
    const centreIds = selectedCentres[paperId] ?? [];
    if (centreIds.length === 0) {
      setError('Select at least one centre to assign.');
      return;
    }
    try {
      const result = await api<{ results: { centre_id: string; ok: boolean }[] }>(
        `/distributions/papers/${paperId}/assign`,
        { method: 'POST', body: JSON.stringify({ centre_ids: centreIds }) }
      );
      const okCount = result.results.filter((r) => r.ok).length;
      setNotice(`Assigned to ${okCount}/${result.results.length} centres (encrypted).`);
      await loadPapers(examId);
      await loadExams();
    } catch (e: any) {
      setError(e.message);
    }
  }

  return (
    <DashboardLayout title="Institution Administrator">
      <div className="mx-auto max-w-5xl space-y-6">
        {error && (
          <div className="rounded-md border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-300">{error}</div>
        )}
        {notice && (
          <div className="rounded-md border border-emerald-800 bg-emerald-950 px-3 py-2 text-sm text-emerald-300">
            {notice}
          </div>
        )}

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h3 className="mb-3 text-sm font-semibold text-white">Question setters</h3>
          <div className="space-y-2">
            {setters.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded border border-slate-800 bg-slate-950 px-3 py-2 text-xs"
              >
                <span className="text-slate-300">
                  {s.full_name} — {s.email}
                </span>
                <span className={s.is_active ? 'text-emerald-400' : 'text-slate-600'}>
                  {s.is_active ? 'active' : 'inactive'}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-600">
            Known limitation: this build seeds exactly one question-setter account and has no
            user-management endpoint yet, so the roster above is static rather than queried live.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h3 className="mb-3 text-sm font-semibold text-white">Exams &amp; papers</h3>
          <div className="space-y-3">
            {exams.length === 0 && <p className="text-sm text-slate-500">No exams yet.</p>}
            {exams.map((exam) => (
              <div key={exam.id} className="rounded-md border border-slate-800 bg-slate-950 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium text-white">{exam.title}</p>
                    <p className="text-xs text-slate-500">
                      {exam.subjects?.name} · status: {exam.status}
                      {exam.scheduled_release_at && (
                        <> · release: {new Date(exam.scheduled_release_at).toLocaleString()}</>
                      )}
                    </p>
                  </div>
                  <button
                    onClick={() => handleGeneratePaper(exam.id)}
                    disabled={generating === exam.id}
                    className="rounded-md border border-blue-700 px-3 py-1.5 text-xs text-blue-300 transition hover:bg-blue-950 disabled:opacity-50"
                  >
                    {generating === exam.id ? 'Generating…' : 'Generate paper (10×9=90)'}
                  </button>
                </div>

                {(exam.status === 'approved' || exam.status === 'scheduled' || exam.status === 'distributed') && (
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="datetime-local"
                      value={releaseDraft[exam.id] ?? ''}
                      onChange={(e) => setReleaseDraft({ ...releaseDraft, [exam.id]: e.target.value })}
                      className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-white"
                    />
                    <button
                      onClick={() => handleSchedule(exam.id)}
                      className="rounded-md border border-amber-700 px-2 py-1 text-xs text-amber-300 transition hover:bg-amber-950"
                    >
                      Schedule release
                    </button>
                  </div>
                )}

                <button
                  onClick={() => loadPapers(exam.id)}
                  className="mt-2 text-xs text-slate-500 underline hover:text-slate-300"
                >
                  Show paper versions
                </button>

                {papersByExam[exam.id] && (
                  <div className="mt-2 space-y-1">
                    {papersByExam[exam.id].map((p) => (
                      <div key={p.id} className="rounded border border-slate-800 bg-slate-900 px-3 py-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">
                            v{p.version} · {p.question_ids.length} questions · {p.total_marks} marks · {p.status}
                          </span>
                          <button onClick={() => handleDownload(p)} className="text-blue-400 underline hover:text-blue-300">
                            Download PDF
                          </button>
                        </div>
                        {p.status === 'approved' && (
                          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2">
                            <span className="text-slate-500">Assign to:</span>
                            {centres.map((c) => (
                              <label key={c.id} className="flex items-center gap-1 text-slate-400">
                                <input
                                  type="checkbox"
                                  checked={(selectedCentres[p.id] ?? []).includes(c.id)}
                                  onChange={() => toggleCentre(p.id, c.id)}
                                />
                                {c.centre_code}
                              </label>
                            ))}
                            <button
                              onClick={() => handleAssign(p.id, exam.id)}
                              className="ml-auto rounded-md border border-emerald-700 px-2 py-1 text-emerald-300 transition hover:bg-emerald-950"
                            >
                              Assign (encrypt + distribute)
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <AuditLogPanel />
      </div>
    </DashboardLayout>
  );
}
