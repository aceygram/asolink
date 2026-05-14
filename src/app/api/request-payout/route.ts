// ============================================================
// POST /api/request-payout
// Auth required (host). Initiates transfer to host's bank.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { initiateTransfer } from "@/lib/paystack";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import crypto from "crypto";

const MINIMUM_PAYOUT_KOBO = 500_000; // ₦5,000

export async function POST(request: NextRequest) {
  try {
    // ── Auth check ────────────────────────────────────────
    const supabase = await createServerComponentClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // ── Rate limit: 3 payout requests per hour ────────────
    const ip = getClientIP(request);
    const { allowed } = rateLimit(`payout:${user.id}:${ip}`, 3, 60 * 60 * 1000);
    if (!allowed) {
      return NextResponse.json({ error: "Too many payout requests" }, { status: 429 });
    }

    const admin = createAdminClient();

    // ── Fetch host data ───────────────────────────────────
    const { data: host } = await admin
      .from("hosts")
      .select("id, full_name, paystack_recipient_code, verification_status, total_earnings, subscription_tier")
      .eq("id", user.id)
      .single();

    if (!host) {
      return NextResponse.json({ error: "Host profile not found" }, { status: 404 });
    }

    if (host.verification_status !== "verified") {
      return NextResponse.json(
        { error: "Account must be verified before requesting payouts" },
        { status: 403 }
      );
    }

    if (!host.paystack_recipient_code) {
      return NextResponse.json(
        { error: "Bank account not linked. Please complete onboarding." },
        { status: 400 }
      );
    }

    if (host.total_earnings < MINIMUM_PAYOUT_KOBO) {
      return NextResponse.json(
        {
          error: `Minimum payout is ₦5,000. Your balance is ₦${(host.total_earnings / 100).toLocaleString()}`,
        },
        { status: 400 }
      );
    }

    // ── Generate unique transfer reference ─────────────────
    const reference = `PAYOUT-${user.id.slice(0, 8)}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

    // ── Initiate Paystack transfer ────────────────────────
    const transferRes = await initiateTransfer({
      source: "balance",
      reason: "AsoLink payout",
      amount: host.total_earnings,
      recipient: host.paystack_recipient_code,
      reference,
    });

    // ── Record payout transaction ─────────────────────────
    await admin.from("transactions").insert({
      host_id: user.id,
      type: "payout_out",
      amount: host.total_earnings,
      paystack_reference: reference,
      status: "pending",
    });

    // ── Reset host earnings after payout initiated ────────
    await admin
      .from("hosts")
      .update({ total_earnings: 0 })
      .eq("id", user.id);

    return NextResponse.json({
      success: true,
      transfer_code: transferRes.data.transfer_code,
      amount_kobo: host.total_earnings,
      reference,
    });
  } catch (err) {
    console.error("[request-payout] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
