// ============================================================
// POST /api/find-order
// Public. Guest enters email → we send an OTP to that address.
// If no orders found we still return success (prevents enumeration).
//
// Security:
//  - Rate limited: 3 requests per IP per 10 min
//  - OTP hashed (sha256) before storage — raw code never persisted
//  - Always returns { success: true } — caller can't tell if email exists
//  - OTP expires in 10 minutes
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import { emailGuestFindOrderOTP } from "@/lib/email";
import crypto from "crypto";
import { z } from "zod";

const schema = z.object({
  email: z.string().email("Enter a valid email address").toLowerCase(),
});

export async function POST(request: NextRequest) {
  const ip = getClientIP(request);
  const { allowed } = rateLimit(`find-order:${ip}`, 3, 10 * 60 * 1000);
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Try again in 10 minutes." },
      { status: 429 }
    );
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }

  const result = schema.safeParse(body);
  if (!result.success) {
    return NextResponse.json(
      { error: result.error.issues[0]?.message ?? "Validation failed" },
      { status: 422 }
    );
  }

  const { email } = result.data;
  const admin = createAdminClient();

  // ── Look up paid orders by guest_email ────────────────────
  // Exclude placeholder emails generated when no email was provided
  const { data: orders } = await admin
    .from("orders")
    .select("id")
    .eq("guest_email", email)
    .not("guest_email", "like", "%@orders.asolink.ng")
    .in("status", ["pending", "paid", "confirmed", "dispatched", "delivered", "disputed"])
    .limit(1); // just need to know if any exist

  // Always respond success — never reveal whether email has orders
  if (!orders || orders.length === 0) {
    console.log(`[find-order] No orders for email (hash: ${crypto.createHash("sha256").update(email).digest("hex").slice(0, 8)})`);
    return NextResponse.json({ success: true });
  }

  // ── Generate & store OTP ──────────────────────────────────
  const { count: recent } = await admin
  .from("otps")
  .select("id", { count: "exact", head: true })
  .eq("phone_hash", crypto.createHash("sha256").update(email).digest("hex"))
  .is("order_id", null)
  .gt("created_at", new Date(Date.now() - 10 * 60 * 1000).toISOString());

  if ((recent ?? 0) >= 3) return NextResponse.json({ success: true });
  const otp = String(crypto.randomInt(100000, 999999));
  const otpHash = crypto.createHash("sha256").update(otp).digest("hex");
  const emailHash = crypto.createHash("sha256").update(email).digest("hex");

  // Get count for the email (for a friendlier OTP message)
  const { count: orderCount } = await admin
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("guest_email", email)
    .not("guest_email", "like", "%@orders.asolink.ng")
    .in("status", ["pending", "paid", "confirmed", "dispatched", "delivered", "disputed"]);

  const { error: insertError } = await admin.from("otps").insert({
    // Reuse the otps table — store email_hash in phone_hash column
    // (both are just identity hashes; no order_id needed for find-order flow)
    phone_hash: emailHash,
    otp_hash: otpHash,
    order_id: null,           // null = find-order OTP, not receipt OTP
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  });

  if (insertError) {
    console.error("[find-order] OTP insert error:", insertError.message);
    // Still return success — don't leak DB errors
    return NextResponse.json({ success: true });
  }

  // ── Email OTP — awaited before response ───────────────────
  try {
    await emailGuestFindOrderOTP({
      to: email,
      otp,
      orderCount: orderCount ?? undefined,
    });
  } catch (err) {
    console.error("[find-order] Email failed:", err);
    // Invalidate the OTP so it can't be guessed if email didn't arrive
    await admin.from("otps").update({ used: true }).eq("otp_hash", otpHash);
  }

  return NextResponse.json({ success: true });
}