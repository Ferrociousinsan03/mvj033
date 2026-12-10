import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLE_HOME_PATH } from '../types/roles';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const result = await login(email, password);
    setSubmitting(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    // Re-fetch profile from localStorage isn't needed; AuthContext already
    // has it in state. Determine redirect from the just-logged-in profile
    // via a short delay-free lookup: AuthContext sets profile synchronously
    // after login resolves, so read it again here via a fresh call.
    const raw = localStorage.getItem('examguard_session');
    if (raw) {
      navigate('/dashboard', { replace: true });
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4">
      <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-8 shadow-xl">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-bold text-white">EXAMGUARD</h1>
          <p className="mt-1 text-sm text-slate-400">Secure. Distribute. Verify. Investigate.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm text-slate-300">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-white outline-none focus:border-blue-500"
              placeholder="you@examguard.test"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-300">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-white outline-none focus:border-blue-500"
              placeholder="••••••••"
            />
          </div>

          {error && (
            <div className="rounded-md border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-blue-600 px-3 py-2 font-medium text-white transition hover:bg-blue-500 disabled:opacity-50"
          >
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div className="mt-6 rounded-md border border-slate-800 bg-slate-950 p-3 text-xs text-slate-500">
          <p className="mb-1 font-medium text-slate-400">Demo accounts (password: Password123!)</p>
          <ul className="space-y-0.5">
            <li>admin@examguard.test — Super Admin</li>
            <li>institution@examguard.test — Institution Admin</li>
            <li>setter@examguard.test — Question Setter</li>
            <li>trustee1..5@examguard.test — Trustee</li>
            <li>centre@examguard.test — Exam Centre</li>
            <li>investigator@examguard.test — Investigator</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
