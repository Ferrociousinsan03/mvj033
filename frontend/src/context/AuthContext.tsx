import React, { createContext, useContext, useEffect, useState } from 'react';
import { API_URL } from '../lib/supabase';
import { Profile } from '../types/roles';

interface AuthState {
  profile: Profile | null;
  accessToken: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<{ error?: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

const STORAGE_KEY = 'examguard_session';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Restore session from localStorage on first load, then confirm it's
  // still valid by calling /api/auth/me.
  useEffect(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      setLoading(false);
      return;
    }
    try {
      const { access_token } = JSON.parse(raw);
      fetch(`${API_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${access_token}` },
      })
        .then(async (r) => {
          if (!r.ok) throw new Error('session invalid');
          const data = await r.json();
          setProfile(data.profile);
          setAccessToken(access_token);
        })
        .catch(() => {
          localStorage.removeItem(STORAGE_KEY);
        })
        .finally(() => setLoading(false));
    } catch {
      localStorage.removeItem(STORAGE_KEY);
      setLoading(false);
    }
  }, []);

  async function login(email: string, password: string) {
    const res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      return { error: data.error || 'Login failed' };
    }
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ access_token: data.session.access_token })
    );
    setAccessToken(data.session.access_token);
    setProfile(data.profile);
    return {};
  }

  async function logout() {
    if (accessToken) {
      await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      }).catch(() => {});
    }
    localStorage.removeItem(STORAGE_KEY);
    setAccessToken(null);
    setProfile(null);
  }

  return (
    <AuthContext.Provider value={{ profile, accessToken, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
