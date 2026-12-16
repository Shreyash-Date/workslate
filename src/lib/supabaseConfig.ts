export interface SupabasePublicConfig {
  url: string;
  anonKey: string;
}

export const REQUIRED_SUPABASE_ENV_VARS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
] as const;

/** Reads public Supabase config without throwing when credentials are not yet set. */
export function getSupabaseConfig(): SupabasePublicConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  // Prefer Supabase's current publishable key; accept the legacy anon key too.
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    return null;
  }
  return { url, anonKey };
}

/** Public configuration check for Supabase Auth & Postgres. */
export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}
