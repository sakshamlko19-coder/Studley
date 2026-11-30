const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export function getSupabaseConfig() {
  if (!isSupabaseConfigured) {
    throw new Error("Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to configure Supabase.");
  }
  return { url: supabaseUrl as string, anonKey: supabaseAnonKey as string };
}
