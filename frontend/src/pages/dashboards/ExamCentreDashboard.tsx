import React, { useEffect, useState } from 'react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { api, downloadFile, fetchBytes } from '../../lib/api';
import { Distribution } from '../../types/models';
import { offlineVerify, VerifyResult } from '../../lib/offlineVerify';

export function ExamCentreDashboard() {
  const [distributions, setDistributions] = useState<Distribution[]>([]);
  const [centreName, setCentreName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [verifyResults, setVerifyResults] = useState<Record<string, { result: VerifyResult; detail: string }>>({});
  const [verifying, setVerifying] = useState<string | null>(null);
  const [simulateTamper, setSimulateTamper] = useState<Record<string, boolean>>({});

  async function load() {
    const data = await api<{ centre: { name: string }; distributions: Distribution[] }>(
      '/distributions/mine'
    );
    setCentreName(data.centre.name);
    setDistributions(data.distributions);
  }

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);

  function isReleased(dist: Distribution) {
    const releaseAt = dist.papers.exams.scheduled_release_at;
    return !!releaseAt && new Date(releaseAt).getTime() <= Date.now();
  }

  async function handleDownload(dist: Distribution) {
    setError(null);
    setNotice(null);
    try {
      await downloadFile(`/distributions/${dist.id}/download`, `exam-paper-v${dist.papers.version}.pdf`);
      setNotice('Downloaded and verified (decrypted server-side with the authorized key).');
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  }

  /**
   * Runs the FULL offline-capable verification chain for one
   * distribution: issues/fetches a signed token, fetches the public
   * key and the decrypted paper bytes (the only parts that need
   * connectivity), then runs the actual RSA-signature + SHA-256 hash
   * check entirely in the browser via Web Crypto -- the same check a
   * centre's machine would run with no internet during the exam.
   * The "simulate tampering" toggle corrupts the fetched bytes before
   * verifying, to demonstrate the tamper-detection path.
   */
  async function handleVerify(dist: Distribution) {
    setError(null);
    setVerifying(dist.id);
    try {
      const tokenRes = await api<{ token: any; public_key: string }>(
        `/verification/distributions/${dist.id}/token`,
        { method: 'POST' }
      );

      const fileBytes = await fetchBytes(`/distributions/${dist.id}/download`);

      let bytesToCheck = fileBytes;
      if (simulateTamper[dist.id]) {
        const corrupted = new Uint8Array(fileBytes.slice(0));
        if (corrupted.length > 0) corrupted[0] = corrupted[0] ^ 0xff; // flip one byte
        bytesToCheck = corrupted.buffer;
      }

      const outcome = await offlineVerify({
        publicKeyPem: tokenRes.public_key,
        tokenPayload: tokenRes.token.token_payload,
        signatureBase64: tokenRes.token.signature,
        fileBytes: bytesToCheck,
      });

      const detail = `signature ${outcome.signatureValid ? 'OK' : 'FAILED'} · hash ${
        outcome.hashMatches ? 'matches' : 'MISMATCH'
      } · window ${outcome.withinWindow ? 'OK' : 'EXPIRED'}`;

      setVerifyResults((prev) => ({ ...prev, [dist.id]: { result: outcome.result, detail } }));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setVerifying(null);
    }
  }

  return (
    <DashboardLayout title="Examination Centre">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-sm text-slate-400">
            Centre: <span className="text-white">{centreName || '—'}</span>
          </p>
        </div>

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
          <h3 className="mb-3 text-sm font-semibold text-white">Assigned exam papers</h3>
          {distributions.length === 0 && (
            <p className="text-sm text-slate-500">No papers have been assigned to your centre yet.</p>
          )}
          <div className="space-y-3">
            {distributions.map((d) => {
              const released = isReleased(d);
              return (
                <div key={d.id} className="rounded-md border border-slate-800 bg-slate-950 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-white">{d.papers.exams.title}</p>
                      <p className="text-xs text-slate-500">
                        v{d.papers.version} · {d.papers.total_marks} marks
                      </p>
                      <p className="text-xs text-slate-500">
                        Release:{' '}
                        {d.papers.exams.scheduled_release_at
                          ? new Date(d.papers.exams.scheduled_release_at).toLocaleString()
                          : 'not scheduled yet'}
                      </p>
                      {d.downloaded_at && (
                        <p className="text-xs text-slate-600">
                          Downloaded {d.download_count}x, last at {new Date(d.downloaded_at).toLocaleString()}
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => handleDownload(d)}
                      disabled={!released}
                      className="rounded-md border border-blue-700 px-3 py-1.5 text-xs text-blue-300 transition hover:bg-blue-950 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {released ? 'Download authorized paper' : 'Locked until release time'}
                    </button>
                  </div>

                  {released && (
                    <div className="mt-3 border-t border-slate-800 pt-3">
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => handleVerify(d)}
                          disabled={verifying === d.id}
                          className="rounded-md border border-purple-700 px-3 py-1.5 text-xs text-purple-300 transition hover:bg-purple-950 disabled:opacity-50"
                        >
                          {verifying === d.id ? 'Verifying…' : 'Verify authenticity (offline-capable)'}
                        </button>
                        <label className="flex items-center gap-1 text-xs text-slate-500">
                          <input
                            type="checkbox"
                            checked={!!simulateTamper[d.id]}
                            onChange={(e) =>
                              setSimulateTamper({ ...simulateTamper, [d.id]: e.target.checked })
                            }
                          />
                          Simulate tampering (flip one byte before checking)
                        </label>
                      </div>

                      {verifyResults[d.id] && (
                        <div
                          className={
                            'mt-2 rounded px-3 py-2 text-xs ' +
                            (verifyResults[d.id].result === 'valid'
                              ? 'border border-emerald-800 bg-emerald-950 text-emerald-300'
                              : 'border border-red-800 bg-red-950 text-red-300')
                          }
                        >
                          <span className="font-semibold uppercase">{verifyResults[d.id].result}</span>
                          {' — '}
                          {verifyResults[d.id].detail}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
