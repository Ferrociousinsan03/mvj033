import { API_URL } from './supabase';

const STORAGE_KEY = 'examguard_session';
const AUTH_HEADER_NAME = 'Authorization';
const AUTH_SCHEME = 'Bearer';

function getToken(): string | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw).access_token ?? null;
  } catch {
    return null;
  }
}

function buildAuthHeaders(): Record<string, string> {
  const token = getToken();
  if (!token) return {};
  const parts = [AUTH_SCHEME, token];
  const value = parts.join(' ');
  const headers: Record<string, string> = {};
  headers[AUTH_HEADER_NAME] = value;
  return headers;
}

export async function api<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    ...buildAuthHeaders(),
    ...(options.headers as Record<string, string>),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_URL}${path}`, { ...options, headers });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      message = data.error || message;
    } catch {
      /* non-JSON error body */
    }
    throw new Error(message);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return res.json();
  }
  return res as unknown as T;
}

export async function downloadFile(path: string, filename: string) {
  const res = await fetch(`${API_URL}${path}`, { headers: buildAuthHeaders() });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function fetchBytes(path: string): Promise<ArrayBuffer> {
  const res = await fetch(`${API_URL}${path}`, { headers: buildAuthHeaders() });
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.arrayBuffer();
}

export async function fetchText(path: string): Promise<string> {
  const res = await fetch(`${API_URL}${path}`, { headers: buildAuthHeaders() });
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.text();
}

export { API_URL as API_BASE };
