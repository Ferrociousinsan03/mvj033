import React from 'react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useAuth } from '../../context/AuthContext';

/**
 * Phase 1 shell dashboard, shared by all 6 roles for now. Each role will
 * get its real feature content in later phases (question bank, approvals,
 * distribution, verification, investigations, etc per DEVELOPMENT_STATUS.md).
 */
export function PlaceholderDashboard({ title, upcoming }: { title: string; upcoming: string[] }) {
  const { profile } = useAuth();

  return (
    <DashboardLayout title={title}>
      <div className="mx-auto max-w-3xl">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-6">
          <h2 className="text-xl font-semibold text-white">Welcome, {profile?.full_name}</h2>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <dt className="text-slate-500">Email</dt>
            <dd className="text-slate-300">{profile?.email}</dd>
            <dt className="text-slate-500">Role</dt>
            <dd className="text-slate-300">{title}</dd>
            {profile?.centre_code && (
              <>
                <dt className="text-slate-500">Centre code</dt>
                <dd className="text-slate-300">{profile.centre_code}</dd>
              </>
            )}
          </dl>
        </div>

        <div className="mt-6 rounded-xl border border-dashed border-slate-700 bg-slate-900/50 p-6">
          <p className="text-sm font-medium text-slate-400">Not implemented yet (coming in later phases)</p>
          <ul className="mt-3 list-inside list-disc space-y-1 text-sm text-slate-500">
            {upcoming.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </div>
    </DashboardLayout>
  );
}
