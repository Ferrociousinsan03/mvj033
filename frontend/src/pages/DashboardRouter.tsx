import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLE_HOME_PATH } from '../types/roles';

/**
 * Lands on /dashboard, then redirects to the role-specific dashboard path.
 */
export default function DashboardRouter() {
  const { profile, loading } = useAuth();

  if (loading) return null;
  if (!profile) return <Navigate to="/login" replace />;

  return <Navigate to={ROLE_HOME_PATH[profile.role]} replace />;
}
