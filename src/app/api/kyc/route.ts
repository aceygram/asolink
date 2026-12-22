import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { kycSchema } from "@/utils/validators";
import { encrypt, hashBVN } from "@/lib/encryption";
import { emailAdminNewKYC } from "@/lib/email";

// POST /api/kyc
// BVN + bank details, submitted from /dashboard/verify.

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

const paystackGet = (path: string) =>
  fetch(`https://api.paystack.co${path}`, {
    headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
    cache: "no-store",
  });

// Look up the bank name ourselves instead of trusting the browser
async function findBankName(code: string): Promise<string | null> {
  let cursor = "";
  for (let page = 0; page < 10; page++) {
    const res = await paystackGet(
      `/bank?country=nigeria&use_cursor=true&perPage=100${cursor}`
    );
    if (!res.ok) return null;
    const json = await res.json();
    const bank = (json.data as Array<{ code: string; name: string }>)
      .find((b) => b.code === code);
    if (bank) return bank.name;
    if (!json.meta?.next) return null;
    cursor = `&next=${encodeURIComponent(json.meta.next)}`;
  }
  return null;
}

export async function POST(request: NextRequest) {
  try {
    // 1. Who is calling?
    const supabase = await createServerComponentClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return fail("Please log in again.", 401);

    // 2. Is the input valid?
    let body: unknown;
    try { body = await request.json(); }
    catch { return fail("Invalid request.", 400); }

    const result = kycSchema.safeParse(body);
    if (!result.success) {
      return fail(result.error.issues[0]?.message ?? "Check your details.", 422);
    }
    const { bvn, bank_code, bank_account_number } = result.data;

    const admin = createAdminClient();

    // 3. Does this host have a profile, and may they submit?
    const { data: host, error: hostError } = await admin
      .from("hosts")
      .select("full_name, verification_status, bvn_hash")
      .eq("id", user.id)
      .maybeSingle();

    if (hostError) return fail("Could not load your profile.", 500);
    if (!host) return fail("Please complete your profile first.", 409);
    if (host.verification_status === "verified") {
      return fail("You are already verified. Contact support to change bank details.", 409);
    }
    if (host.verification_status === "pending" && host.bvn_hash) {
      return fail("Your verification is already under review.", 409);
    }

    // 4. Rate limit
    const { data: allowed, error: limitError } = await admin.rpc("record_kyc_attempt", {
      p_user_id: user.id,
    });
    if (limitError) return fail("Verification is unavailable. Try again later.", 503);
    if (!allowed) return fail("Too many attempts. Try again in an hour.", 429);

    // 5. The account MUST resolve, or we save nothing
    const resolveRes = await paystackGet(
      `/bank/resolve?account_number=${encodeURIComponent(bank_account_number)}&bank_code=${encodeURIComponent(bank_code)}`
    );
    const resolved = await resolveRes.json().catch(() => null);
    const accountName: string = resolved?.data?.account_name ?? "";

    if (!resolveRes.ok || !accountName) {
      console.error("[kyc] Resolve failed:", resolveRes.status, resolved?.message);
      return fail("We could not verify that bank account. Check the details or try later.", 422);
    }

    const bankName = await findBankName(bank_code);
    if (!bankName) return fail("Could not confirm your bank. Try again.", 502);

    // 6. Save. The database unique index blocks duplicate BVNs.
    const { data: saved, error: saveError } = await admin
      .from("hosts")
      .update({
        bvn: encrypt(bvn),
        bvn_hash: hashBVN(bvn),
        bank_code,
        bank_name: bankName,
        bank_account_number,
        account_name: accountName,
        paystack_recipient_code: null, // old payout recipient must not be reused
        verification_status: "pending",
      })
      .eq("id", user.id)
      .or("verification_status.is.null,verification_status.neq.verified")
      .select("id");

    if (saveError?.code === "23505") {
      return fail("These details could not be used. Please contact support.", 409);
    }
    if (saveError || !saved?.length) {
      console.error("[kyc] Save failed:", saveError?.message);
      return fail("Failed to save your details.", 500);
    }

    // 7. Tell the admin (awaited: Vercel may kill unfinished requests)
    try {
      await emailAdminNewKYC({ hostName: host.full_name, hostEmail: user.email ?? "" });
    } catch (err) {
      console.error("[kyc] Admin email failed:", err instanceof Error ? err.message : "Unknown");
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[kyc]", err instanceof Error ? err.message : "Unknown error");
    return fail("Internal server error", 500);
  }
}