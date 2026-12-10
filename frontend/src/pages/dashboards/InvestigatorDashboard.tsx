import React, { useEffect, useState } from 'react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { api } from '../../lib/api';
import { API_URL } from '../../lib/supabase';

interface Investigation {
  id: string;
  title: string;
  status: string;
  created_at: string;
  report: any;
}

interface Match {
  id: string;
  match_type: 'exact' | 'partial' | 'similar';
  similarity_score: number;
  extracted_snippet: string;
  questions: { question_text: string } | null;
}

const MATCH_STYLE: Record<string, string> = {
  exact: 'bg-red-950 text-red-300 border-red-800',
  partial: 'bg-amber-950 text-amber-300 border-amber-800',
  similar: 'bg-slate-800 text-slate-300 border-slate-700',
};

function sessionHeaders(): Record<string, string> {
  const raw = localStorage.getItem('examguard_session');
  if (!raw) return {};
  const t = JSON.parse(raw).access_token;
  const h: Record<string, string> = {};
  h['Authorization'] = ['Bearer', t].join(' ');
  return h;
}

export function InvestigatorDashboard() {
  const [list, setList] = useState<Investigation[]>([]);
  const [selected, setSelected] = useState<{ investigation: Investigation; matches: Match[] } | null>(null);
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const d = await api<{ investigations: Investigation[] }>('/investigations');
    setList(d.investigations);
  }

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);

  async function openReport(id: string) {
    setError(null);
    try {
      const d = await api<{ investigation: Investigation; matches: Match[] }>(`/investigations/${id}`);
      setSelected(d);
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setError('Choose a file first.');
    setError(null);
    setBusy(true);
    try {
      const form = new FormData();
      form.append('title', title);
      form.append('file', file);
      const res = await fetch(`${API_URL}/investigations`, {
        method: 'POST',
        headers: sessionHeaders(),
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      setTitle('');
      setFile(null);
      await load();
      await openReport(data.investigation.id);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const r = selected?.investigation.report;

  return (
    <DashboardLayout title="Investigator">
      <div className="mx-auto max-w-5xl space-y-6">
        {error && (
          <div className="rounded-md border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-300">{error}</div>
        )}

        <form onSubmit={handleUpload} className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h3 className="text-sm font-semibold text-white">Upload suspected leaked paper</h3>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Case title, e.g. WhatsApp leak – Physics mid-term"
            className="w-full rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-white outline-none focus:border-blue-500"
          />
          <input
            type="file"
            accept="image/*,application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block text-sm text-slate-400"
          />
          <p className="text-xs text-slate-500">
            Photos (JPG/PNG) are OCR'd with Tesseract. PDFs use their embedded text layer.
          </p>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {busy ? 'Running OCR + matching… (10–30s)' : 'Analyze'}
          </button>
        </form>

        <div className="grid gap-6 md:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 md:col-span-1">
            <h3 className="mb-3 text-sm font-semibold text-white">Investigations</h3>
            {list.length === 0 && <p className="text-sm text-slate-500">None yet.</p>}
            <div className="space-y-2">
              {list.map((inv) => (
                <button
                  key={inv.id}
                  onClick={() => openReport(inv.id)}
                  className={
                    'w-full rounded border px-3 py-2 text-left text-xs transition hover:bg-slate-800 ' +
                    (selected?.investigation.id === inv.id ? 'border-blue-700' : 'border-slate-800')
                  }
                >
                  <p className="text-slate-200">{inv.title}</p>
                  <p className="text-slate-500">
                    {inv.status} · {new Date(inv.created_at).toLocaleString()}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 md:col-span-2">
            {!selected && <p className="text-sm text-slate-500">Select an investigation to view its report.</p>}
            {selected && (
              <div className="space-y-4">
                <h3 className="font-semibold text-white">{selected.investigation.title}</h3>

                {r ? (
                  <>
                    <div className="grid grid-cols-4 gap-2 text-center text-xs">
                      <Stat label="Chunks" value={r.candidate_chunks_found} />
                      <Stat label="Exact" value={r.exact_matches} />
                      <Stat label="Partial" value={r.partial_matches} />
                      <Stat label="Similar" value={r.similar_matches} />
                    </div>

                    {r.extraction_note && (
                      <p className="rounded border border-amber-800 bg-amber-950 p-2 text-xs text-amber-300">
                        {r.extraction_note}
                      </p>
                    )}

                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase text-slate-400">Matched questions</p>
                      {selected.matches.length === 0 && (
                        <p className="text-xs text-slate-500">No matches against the question bank.</p>
                      )}
                      <div className="space-y-2">
                        {selected.matches.map((m) => (
                          <div key={m.id} className={'rounded border p-2 text-xs ' + MATCH_STYLE[m.match_type]}>
                            <p className="font-semibold uppercase">
                              {m.match_type} · {(Number(m.similarity_score) * 100).toFixed(1)}%
                            </p>
                            <p className="mt-1">Bank: {m.questions?.question_text}</p>
                            <p className="mt-1 opacity-70">Found in upload: {m.extracted_snippet}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase text-slate-400">Potential source papers</p>
                      {(r.suspected_source_papers ?? []).map((p: any) => (
                        <p key={p.paper_id} className="text-xs text-slate-300">
                          {p.exam_title} v{p.version} — {p.matched_question_count} matched question(s)
                        </p>
                      ))}
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase text-slate-400">Question-setter records</p>
                      {(r.relevant_question_setters ?? []).map((s: any) => (
                        <p key={s.id} className="text-xs text-slate-300">
                          {s.full_name} ({s.email}) — authored {s.matched_question_count} matched question(s)
                        </p>
                      ))}
                    </div>

                    <p className="rounded border border-slate-700 bg-slate-950 p-3 text-xs italic text-slate-400">
                      ⚠ {r.disclaimer}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-slate-500">Status: {selected.investigation.status}</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded border border-slate-800 bg-slate-950 p-2">
      <p className="text-lg font-semibold text-white">{value ?? 0}</p>
      <p className="text-slate-500">{label}</p>
    </div>
  );
}
