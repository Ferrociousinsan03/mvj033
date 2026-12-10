import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types/roles';

export function ProtectedRoute({
  allowed,
  children,
}: {
  allowed: UserRole[];
  children: React.ReactNode;
}) {
  const { profile, loading } = useAuth();

  if (loading) {
    return <div className="flex h-screen items-center justify-center text-slate-400">Loading…</div>;
  }
  if (!profile) {
    return <Navigate to="/login" replace />;
  }
  if (!allowed.includes(profile.role)) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}
