"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/supabaseConfig";
import type { Database } from "./database.types";

let browserClient: SupabaseClient<Database> | null = null;

/** Returns a singleton Supabase browser client, or null when unconfigured. */
export function createSupabaseBrowserClient(): SupabaseClient<Database> | null {
  const config = getSupabaseConfig();
  if (!config) return null;

  if (!browserClient) {
    browserClient = createBrowserClient<Database>(config.url, config.anonKey);
  }
  return browserClient;
}
