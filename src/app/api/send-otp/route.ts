// ============================================================
// POST /api/send-otp
// Generates a receipt-confirmation OTP and emails it to the guest.
//
// Flow:
//   Guest clicks "I have received my fabric" on /order/[id]
//   → POST /api/send-otp { order_id }
//   → OTP generated, hashed, stored in otps table
//   → emailGuestReceiptOTP sends branded email via Resend
//   → Response: { success, hint } (masked email address)
//
// Guest then enters the code on the order page which calls
// POST /api/confirm-receipt { order_id, otp }
//
// OTP is email-only. SMS fallback has been intentionally removed —
// if the guest has no email, the host must confirm manually via
// the admin panel or the 14-day auto-release applies.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import { emailGuestReceiptOTP } from "@/lib/email";
import crypto from "crypto";
import { z } from "zod";

const schema = z.object({ order_id: z.string().uuid() });

export async function POST(request: NextRequest) {
  const ip = getClientIP(request);

  // ── Rate limit: 5 OTP requests per IP per 10 minutes ─────
  const { allowed } = rateLimit(`send-otp:${ip}`, 5, 10 * 60 * 1000);
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait 10 minutes before trying again." },
      { status: 429 }
    );
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const result = schema.safeParse(body);
  if (!result.success) {
    return NextResponse.json({ error: "Invalid order ID" }, { status: 422 });
  }

  const { order_id } = result.data;
  const admin = createAdminClient();

  // ── Fetch order + event title in one join ─────────────────
  // guest_email: required for OTP delivery
  // events.title: included in the OTP email so guest knows which event
  const { data: order } = await admin
    .from("orders")
    .select("id, guest_name, guest_phone, guest_email, status, event_id, events(title)")
    .eq("id", order_id)
    .single();

  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  // OTP can only be requested once the host has dispatched the fabric
  if (order.status !== "dispatched") {
    return NextResponse.json(
      { error: "Order cannot be confirmed at this stage" },
      { status: 400 }
    );
  }

  // ── Per-order rate limit: 5 OTPs per order per 10 minutes ─
  const { allowed: orderAllowed } = rateLimit(
    `send-otp-order:${order_id}`,
    5,
    10 * 60 * 1000
  );
  if (!orderAllowed) {
    return NextResponse.json(
      { error: "Too many attempts for this order. Please wait 10 minutes." },
      { status: 429 }
    );
  }

  // ── Validate guest has a real email ──────────────────────
  const hasEmail =
    typeof order.guest_email === "string" &&
    order.guest_email.includes("@") &&
    !order.guest_email.includes("@orders.asolink.ng");

  if (!hasEmail) {
    // Guest didn't provide an email at checkout. They will need to
    // contact the host or wait for the 14-day auto-release.
    console.log(`[send-otp] Order ${order_id} has no guest email — OTP cannot be sent`);
    return NextResponse.json(
      {
        error: "No email address found for this order. Please contact the host directly.",
        code: "NO_EMAIL",
      },
      { status: 400 }
    );
  }

  // ── Generate OTP ──────────────────────────────────────────
  // 6-digit number, left-padded so "012345" stays 6 chars
  const { count: recent } = await admin
  .from("otps")
  .select("id", { count: "exact", head: true })
  .eq("order_id", order_id)
  .gt("created_at", new Date(Date.now() - 10 * 60 * 1000).toISOString());

  if ((recent ?? 0) >= 3) {
    return NextResponse.json({ error: "Please wait 10 minutes before requesting another code." }, { status: 429 });
  }
  const otp = String(crypto.randomInt(100000, 999999));
  const otpHash = crypto.createHash("sha256").update(otp).digest("hex");
  const phoneHash = crypto.createHash("sha256").update(order.guest_phone).digest("hex");

  // ── Store hashed OTP ──────────────────────────────────────
  // The raw OTP is never persisted — only the sha256 hash.
  // confirm-receipt does a constant-time hash comparison.
  const { error: insertError } = await admin.from("otps").insert({
    phone_hash: phoneHash,
    otp_hash: otpHash,
    order_id,
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  });

  if (insertError) {
    console.error("[send-otp] Failed to store OTP:", insertError.message);
    return NextResponse.json({ error: "Failed to generate code" }, { status: 500 });
  }

  // ── Email the OTP ─────────────────────────────────────────
  const eventTitle = (order.events as { title?: string } | null)?.title ?? "your event";

  const { success, error: emailError } = await emailGuestReceiptOTP({
    to: order.guest_email!,
    guestName: order.guest_name,
    eventTitle,
    otp,
    orderId: order_id,
  });

  if (!success) {
    console.error("[send-otp] Email failed:", emailError);
    // Mark the OTP as used so it can't be brute-forced if email failed
    await admin.from("otps").update({ used: true }).eq("otp_hash", otpHash);
    return NextResponse.json(
      { error: "Failed to send confirmation code. Please try again." },
      { status: 500 }
    );
  }

  // Return a masked email hint so the UI can show "Code sent to ch***@gmail.com"
  const hint = order.guest_email!.replace(/^(.{2}).+(@.+)$/, "$1***$2");
  console.log(`[send-otp] OTP emailed for order ${order_id}`);

  return NextResponse.json({ success: true, method: "email", hint });
}