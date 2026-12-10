import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import Login from './pages/Login';
import DashboardRouter from './pages/DashboardRouter';
import { PlaceholderDashboard } from './pages/dashboards/PlaceholderDashboard';
import { AdminDashboard } from './pages/dashboards/AdminDashboard';
import { QuestionSetterDashboard } from './pages/dashboards/QuestionSetterDashboard';
import { TrusteeDashboard } from './pages/dashboards/TrusteeDashboard';
import { ExamCentreDashboard } from './pages/dashboards/ExamCentreDashboard';
import { InvestigatorDashboard } from './pages/dashboards/InvestigatorDashboard';
import { InstitutionAdminDashboard } from './pages/dashboards/InstitutionAdminDashboard';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<Login />} />
          <Route path="/dashboard" element={<DashboardRouter />} />

          <Route
            path="/dashboard/admin"
            element={
              <ProtectedRoute allowed={['super_admin']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/institution"
            element={
              <ProtectedRoute allowed={['institution_admin']}>
                <InstitutionAdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/setter"
            element={
              <ProtectedRoute allowed={['question_setter']}>
                <QuestionSetterDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/trustee"
            element={
              <ProtectedRoute allowed={['trustee']}>
                <TrusteeDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/centre"
            element={
              <ProtectedRoute allowed={['exam_centre']}>
                <ExamCentreDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/investigator"
            element={
              <ProtectedRoute allowed={['investigator']}>
                <InvestigatorDashboard />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
