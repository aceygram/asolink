import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { hostProfileSchema, kycSchema } from "@/utils/validators";
import { encrypt, hashBVN } from "@/lib/encryption";
import { emailAdminNewKYC } from "@/lib/email";
import { z } from "zod";

// ── Two schemas for two call sites ───────────────────────
//
// profileOnlySchema — called from /onboarding (new user signup)
//   Saves name + phone, sets verification_status = "unverified"
//   No BVN or bank required.
//
// fullKycSchema — called from /dashboard/verify (host wants to withdraw)
//   Saves name + phone + encrypted BVN + bank details
//   Sets verification_status = "pending" (admin reviews)
//
// The route detects which path to take by checking if bvn is present.

const profileOnlySchema = hostProfileSchema.extend({
  bank_name: z.string().optional(),
});

const fullKycSchema = hostProfileSchema.merge(kycSchema).extend({
  bank_name: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerComponentClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body: unknown;
    try { body = await request.json(); }
    catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

    const admin = createAdminClient();

    // ── Detect which path: KYC or profile-only ────────────
    const hasKYC =
      body !== null &&
      typeof body === "object" &&
      "bvn" in (body as object) &&
      typeof (body as Record<string, unknown>).bvn === "string" &&
      ((body as Record<string, unknown>).bvn as string).length > 0;

    if (!hasKYC) {
      // ── PATH A: Profile-only (from /onboarding) ──────────
      const result = profileOnlySchema.safeParse(body);
      if (!result.success) {
        return NextResponse.json(
          { error: "Validation failed", details: result.error.flatten() },
          { status: 422 }
        );
      }

      const { full_name, phone } = result.data;

      // Upsert profile — on conflict (existing host) update name + phone only.
      // verification_status defaults to "unverified" on INSERT.
      // On UPDATE we use a raw query to avoid overwriting an existing
      // "pending" or "verified" status from a previous KYC submission.
      const { data: existingHost } = await admin
        .from("hosts")
        .select("id, verification_status")
        .eq("id", user.id)
        .maybeSingle();

      const { error: upsertError } = await admin.from("hosts").upsert(
        {
          id: user.id,
          full_name,
          phone,
          // Preserve existing verification_status if host already submitted KYC
          verification_status: existingHost?.verification_status ?? "unverified",
        },
        { onConflict: "id" }
      );

      if (upsertError) {
        console.error("[onboarding] Profile upsert error:", upsertError.message);
        return NextResponse.json({ error: "Failed to save profile" }, { status: 500 });
      }

      return NextResponse.json({ success: true });
    }

    // ── PATH B: Full KYC (from /dashboard/verify) ─────────
    const result = fullKycSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.flatten() },
        { status: 422 }
      );
    }

    const { full_name, phone, bvn, bank_code, bank_account_number, bank_name } = result.data;

    // Duplicate BVN check — prevent one BVN on multiple accounts
    const bvnHash = hashBVN(bvn);
    const { data: existingBVN } = await admin
      .from("hosts")
      .select("id")
      .eq("bvn_hash", bvnHash)
      .neq("id", user.id)
      .maybeSingle();

    if (existingBVN) {
      return NextResponse.json(
        { error: "This BVN is already linked to another account." },
        { status: 409 }
      );
    }

    const encryptedBVN = encrypt(bvn);

    // Resolve account name from Paystack
    let accountName = "";
    try {
      const psRes = await fetch(
        `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(bank_account_number)}&bank_code=${encodeURIComponent(bank_code)}`,
        { headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` } }
      );
      if (psRes.ok) {
        const psData = await psRes.json();
        accountName = psData.data?.account_name ?? "";
      }
    } catch { /* non-critical */ }

    // Resolve bank name if not passed from client
    let resolvedBankName = bank_name ?? "";
    if (!resolvedBankName) {
      try {
        const banksRes = await fetch(
          `https://api.paystack.co/bank?country=nigeria&perPage=100`,
          {
            headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
            next: { revalidate: 86400 },
          }
        );
        if (banksRes.ok) {
          const banksData = await banksRes.json();
          const found = (banksData.data as Array<{ code: string; name: string }>)
            .find((b) => b.code === bank_code);
          resolvedBankName = found?.name ?? "";
        }
      } catch { /* non-critical */ }
    }

    const { error: kycError } = await admin.from("hosts").upsert(
      {
        id: user.id,
        full_name,
        phone,
        bvn: encryptedBVN,
        bvn_hash: bvnHash,
        bank_code,
        bank_name: resolvedBankName,
        bank_account_number,
        account_name: accountName,
        verification_status: "pending",
      },
      { onConflict: "id" }
    );

    if (kycError) {
      console.error("[onboarding] KYC upsert error:", kycError.message);
      return NextResponse.json({ error: "Failed to save KYC details" }, { status: 500 });
    }

    // Notify admin of new KYC submission — awaited so it sends before response
    try {
      await emailAdminNewKYC({ hostName: full_name, hostEmail: user.email ?? "" });
    } catch (err) {
      console.error("[onboarding] Admin email failed:", err);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[onboarding]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}