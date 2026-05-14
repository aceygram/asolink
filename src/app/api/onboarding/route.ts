// ============================================================
// POST /api/onboarding
// Auth required. Saves host profile + encrypted KYC data.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { hostProfileSchema, kycSchema } from "@/utils/validators";
import { encrypt, hashBVN } from "@/lib/encryption";

const onboardingSchema = hostProfileSchema.merge(kycSchema);

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerComponentClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const result = onboardingSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.flatten() },
        { status: 422 }
      );
    }

    const { full_name, phone, bvn, bank_code, bank_account_number } = result.data;
    const admin = createAdminClient();

    // ── Check for duplicate BVN (using hash, never plaintext) ──
    const bvnHash = hashBVN(bvn);
    const { data: existingBVN } = await admin
      .from("hosts")
      .select("id")
      .eq("bvn_hash", bvnHash)
      .neq("id", user.id) // Allow re-submission for same user
      .maybeSingle();

    if (existingBVN) {
      return NextResponse.json(
        { error: "This BVN is already linked to another account." },
        { status: 409 }
      );
    }

    // ── Encrypt BVN before storing ────────────────────────
    const encryptedBVN = encrypt(bvn);

    // ── Resolve account name via Paystack ─────────────────
    let accountName = "";
    try {
      const paystackRes = await fetch(
        `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(bank_account_number)}&bank_code=${encodeURIComponent(bank_code)}`,
        {
          headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
        }
      );
      if (paystackRes.ok) {
        const data = await paystackRes.json();
        accountName = data.data?.account_name ?? "";
      }
    } catch {
      // Non-critical: continue without account name
    }

    // ── Upsert host record ────────────────────────────────
    const { error: upsertError } = await admin.from("hosts").upsert(
      {
        id: user.id,
        full_name,
        phone,
        bvn: encryptedBVN,
        bvn_hash: bvnHash,
        bank_code,
        bank_account_number,
        account_name: accountName,
        verification_status: "pending",
      },
      { onConflict: "id" }
    );

    if (upsertError) {
      console.error("[onboarding] DB error:", upsertError.message);
      return NextResponse.json({ error: "Failed to save details" }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[onboarding] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
