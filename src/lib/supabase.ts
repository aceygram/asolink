// ============================================================
// AsoLink – Browser Supabase Client (safe for Client Components)
// Only exports createClient() which uses the public anon key.
// ============================================================

import { createBrowserClient } from "@supabase/ssr";

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing env var: ${key}`);
  return value;
}

// Used in Client Components ("use client")
export function createClient() {
  return createBrowserClient(
    requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY")
  );
}
