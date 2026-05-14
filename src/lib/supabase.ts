// ============================================================
// AsoLink – Browser Supabase Client (safe for Client Components)
// ============================================================

import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      `Supabase env vars missing. Got URL: "${url ? "set" : "MISSING"}", KEY: "${key ? "set" : "MISSING"}". ` +
      `Check NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in Vercel → Settings → Environment Variables, then redeploy.`
    );
  }

  return createBrowserClient(url, key);
}
