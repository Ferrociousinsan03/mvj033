import React from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { ROLE_LABELS } from '../types/roles';
import { NotificationBell } from './NotificationBell';

export function DashboardLayout({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const { profile, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-slate-950">
      <header className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-6 py-4">
        <div>
          <h1 className="text-lg font-semibold text-white">EXAMGUARD</h1>
          <p className="text-xs text-slate-500">{title}</p>
        </div>
        <div className="flex items-center gap-4">
          <NotificationBell />
          <div className="text-right">
            <p className="text-sm text-white">{profile?.full_name}</p>
            <p className="text-xs text-slate-500">
              {profile ? ROLE_LABELS[profile.role] : ''}
            </p>
          </div>
          <button
            onClick={handleLogout}
            className="rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-300 transition hover:bg-slate-800"
          >
            Log out
          </button>
        </div>
      </header>
      <main className="p-6">{children}</main>
    </div>
  );
}
