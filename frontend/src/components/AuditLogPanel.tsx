import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';

interface AuditLog {
  id: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: any;
  created_at: string;
  profiles: { full_name: string; email: string; role: string } | null;
}

/**
 * Shared audit-log review panel, used by any admin-level dashboard.
 * Only super_admin / institution_admin can hit the backing endpoint;
 * the backend itself enforces that, this is purely the display.
 */
export function AuditLogPanel() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load(actionFilter?: string) {
    setLoading(true);
    setError(null);
    try {
      const qs = actionFilter ? `?action=${encodeURIComponent(actionFilter)}` : '';
      const d = await api<{ logs: AuditLog[] }>(`/audit${qs}`);
      setLogs(d.logs);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white">Audit log</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load(filter);
          }}
          className="flex gap-2"
        >
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter by action, e.g. 'paper.'"
            className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-white outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            className="rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"
          >
            Filter
          </button>
        </form>
      </div>

      {error && <p className="mb-2 text-xs text-red-400">{error}</p>}
      {loading && <p className="text-xs text-slate-500">Loading…</p>}

      <div className="max-h-96 space-y-1 overflow-y-auto">
        {!loading && logs.length === 0 && <p className="text-xs text-slate-500">No audit entries found.</p>}
        {logs.map((log) => (
          <div
            key={log.id}
            className="grid grid-cols-[auto_1fr_auto] gap-3 rounded border border-slate-800 bg-slate-950 px-3 py-2 text-xs"
          >
            <span className="text-slate-500">{new Date(log.created_at).toLocaleString()}</span>
            <span className="text-slate-300">
              <span className="font-mono text-emerald-400">{log.action}</span>
              {log.entity_type && <span className="text-slate-600"> on {log.entity_type}</span>}
            </span>
            <span className="text-slate-500">{log.profiles?.full_name ?? 'system'}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
