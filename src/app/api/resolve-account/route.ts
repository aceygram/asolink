// GET /api/resolve-account?account_number=&bank_code=
// Used on /dashboard/verify. Keeps the Paystack secret key on the server.

import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

export async function GET(request: NextRequest) {
  try {
    // Logged-in users only, so strangers cannot look up account names
    const supabase = await createServerComponentClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return fail("Please log in again.", 401);

    const { searchParams } = new URL(request.url);
    const account_number = searchParams.get("account_number")?.trim() ?? "";
    const bank_code = searchParams.get("bank_code")?.trim() ?? "";

    // Some Paystack bank codes contain letters
    if (!/^\d{10}$/.test(account_number) || !/^[0-9A-Za-z]{3,6}$/.test(bank_code)) {
      return fail("Invalid account details.", 422);
    }

    // Limit stored in the database, so it holds across all Vercel instances
    const { data: allowed, error: limitError } = await createAdminClient().rpc(
      "record_lookup_attempt",
      { p_user_id: user.id }
    );
    if (limitError) return fail("Lookup is unavailable. Try again later.", 503);
    if (!allowed) return fail("Too many lookups. Try again in an hour.", 429);

    const res = await fetch(
      `https://api.paystack.co/bank/resolve?account_number=${account_number}&bank_code=${bank_code}`,
      {
        headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
        cache: "no-store",
      }
    );
    const data = await res.json().catch(() => null);

    if (!res.ok || !data?.status) {
      // The real reason goes to Vercel logs, not to the browser
      console.error("[resolve-account] Paystack:", res.status, data?.message);
      return fail("Could not verify this account.", 400);
    }

    return NextResponse.json({ account_name: data.data.account_name });
  } catch (err) {
    console.error("[resolve-account]", err instanceof Error ? err.message : "Unknown error");
    return fail("Failed to verify account.", 500);
  }
}