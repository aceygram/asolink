// ============================================================
// POST /api/confirm-receipt
// Guest marks their order as received. Uses OTP verification.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { z } from "zod";
import crypto from "crypto";
import { rateLimit, getClientIP } from "@/lib/rate-limit";

const schema = z.object({
  order_id: z.string().uuid(),
  otp: z.string().length(6),
});

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIP(request);

    // ── Rate limit: 10 attempts per IP per hour ───────────
    const { allowed } = rateLimit(`confirm-receipt:${ip}`, 10, 60 * 60 * 1000);
    if (!allowed) {
      return NextResponse.json({ error: "Too many attempts" }, { status: 429 });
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

    const { order_id, otp } = result.data;
    const admin = createAdminClient();

    // ── Fetch OTP record ──────────────────────────────────
    const { data: otpRecord } = await admin
      .from("otps")
      .select("id, otp_hash, expires_at, used, order_id")
      .eq("order_id", order_id)
      .eq("used", false)
      .order("created_at", { ascending: false })
      .limit(1)
      .single();

    if (!otpRecord) {
      return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 400 });
    }

    if (new Date(otpRecord.expires_at) < new Date()) {
      return NextResponse.json({ error: "OTP has expired. Request a new one." }, { status: 400 });
    }

    // ── Verify OTP (constant-time comparison) ─────────────
    const inputHash = crypto.createHash("sha256").update(otp).digest("hex");
    const validHash = Buffer.from(otpRecord.otp_hash, "hex");
    const inputHashBuf = Buffer.from(inputHash, "hex");

    if (validHash.length !== inputHashBuf.length || !crypto.timingSafeEqual(validHash, inputHashBuf)) {
      return NextResponse.json({ error: "Invalid OTP" }, { status: 400 });
    }

    // ── Mark OTP used ─────────────────────────────────────
    await admin.from("otps").update({ used: true }).eq("id", otpRecord.id);

    // ── Update order status ───────────────────────────────
    const { data: order } = await admin
      .from("orders")
      .update({ status: "delivered", received_at: new Date().toISOString() })
      .eq("id", order_id)
      .select("event_id, amount_paid, status")
      .single();

    // Then check status manually
    if (!order || (order.status !== "paid" && order.status !== "dispatched")) {
      return NextResponse.json(
        { error: "Order cannot be confirmed at this stage" },
        { status: 400 }
      );
    }

    // Release escrow: funds now withdrawable by host
    const { data: event } = await admin
      .from("events")
      .select("host_id")
      .eq("id", order.event_id)
      .single();

    if (event) {
      await admin.rpc("release_pending_to_earnings", {
        host_id: event.host_id,
        amount: order.amount_paid,
      });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[confirm-receipt] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
