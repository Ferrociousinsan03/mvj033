import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!url || !anonKey) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in frontend/.env');
}

// Anon-key client: used ONLY for Supabase Auth (sign in / session refresh).
// All application data goes through our own backend API, never directly
// from the frontend to Supabase tables.
export const supabase = createClient(url, anonKey);

export const API_URL = import.meta.env.VITE_API_URL as string;
