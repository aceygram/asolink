import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { hostProfileSchema, kycSchema } from "@/utils/validators";
import { encrypt, hashBVN } from "@/lib/encryption";
import { emailAdminNewKYC } from "@/lib/email";
import { z } from "zod";

const onboardingSchema = hostProfileSchema.merge(kycSchema).extend({
  bank_name: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerComponentClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    let body: unknown;
    try { body = await request.json(); }
    catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

    const result = onboardingSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: "Validation failed", details: result.error.flatten() }, { status: 422 });
    }

    const { full_name, phone, bvn, bank_code, bank_account_number, bank_name } = result.data;
    const admin = createAdminClient();

    // Duplicate BVN check
    const bvnHash = hashBVN(bvn);
    const { data: existingBVN } = await admin.from("hosts").select("id").eq("bvn_hash", bvnHash).neq("id", user.id).maybeSingle();
    if (existingBVN) return NextResponse.json({ error: "This BVN is already linked to another account." }, { status: 409 });

    const encryptedBVN = encrypt(bvn);

    // Resolve account name if not provided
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

    // Resolve bank name from Paystack banks list if not passed
    let resolvedBankName = bank_name ?? "";
    if (!resolvedBankName) {
      try {
        const banksRes = await fetch(`https://api.paystack.co/bank?country=nigeria&perPage=100`, {
          headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
          next: { revalidate: 86400 },
        });
        if (banksRes.ok) {
          const banksData = await banksRes.json();
          const found = (banksData.data as Array<{ code: string; name: string }>).find(b => b.code === bank_code);
          resolvedBankName = found?.name ?? "";
        }
      } catch { /* non-critical */ }
    }

    await admin.from("hosts").upsert({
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
    }, { onConflict: "id" });

    // Notify admin of new KYC submission
    emailAdminNewKYC({ hostName: full_name, hostEmail: user.email ?? "" }).catch(console.error);

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[onboarding]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
