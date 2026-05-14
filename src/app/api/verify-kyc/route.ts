// ============================================================
// POST /api/verify-kyc
// Admin only. Verifies host KYC and creates Paystack recipient.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { createTransferRecipient } from "@/lib/paystack";

import { z } from "zod";

const schema = z.object({
  host_id: z.string().uuid(),
  action: z.enum(["verify", "reject"]),
  rejection_reason: z.string().max(500).optional(),
});

export async function POST(request: NextRequest) {
  try {
    // ── Admin auth check ──────────────────────────────────
    const supabase = await createServerComponentClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user || user.email !== process.env.ADMIN_EMAIL) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const result = schema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 422 });
    }

    const { host_id, action } = result.data;
    const admin = createAdminClient();

    if (action === "reject") {
      await admin
        .from("hosts")
        .update({ verification_status: "rejected" })
        .eq("id", host_id);

      return NextResponse.json({ success: true, status: "rejected" });
    }

    // ── Verify: fetch host and create Paystack recipient ──
    const { data: host } = await admin
      .from("hosts")
      .select("full_name, bank_code, bank_account_number, bvn, account_name")
      .eq("id", host_id)
      .single();

    if (!host) {
      return NextResponse.json({ error: "Host not found" }, { status: 404 });
    }

    // Create Paystack transfer recipient
    const recipientRes = await createTransferRecipient({
      name: host.account_name || host.full_name,
      account_number: host.bank_account_number,
      bank_code: host.bank_code,
    });

    // Update host status
    await admin
      .from("hosts")
      .update({
        verification_status: "verified",
        paystack_recipient_code: recipientRes.data.recipient_code,
      })
      .eq("id", host_id);

    return NextResponse.json({
      success: true,
      status: "verified",
      recipient_code: recipientRes.data.recipient_code,
    });
  } catch (err) {
    console.error("[verify-kyc] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
