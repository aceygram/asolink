// ============================================================
// POST /api/send-otp
// Generates a 6-digit OTP, hashes it, stores it, and sends
// it via EMAIL to the guest for receipt confirmation.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import crypto from "crypto";
import { z } from "zod";

const schema = z.object({ order_id: z.string().uuid() });

const RESEND_BASE = "https://api.resend.com";
const FROM = "promiseokeke797@gmail.com";
const RESEND_TIMEOUT = 5000;

function getResendKey(): string {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not set");
  return key;
}

async function sendEmailOTP({ to, otp, guestName }: { to: string; otp: string; guestName: string }) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), RESEND_TIMEOUT);

  try {
    const res = await fetch(`${RESEND_BASE}/emails`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${getResendKey()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: FROM,
        to,
        subject: "Your AsoLink Order Confirmation Code",
        html: `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{font-family:'Helvetica Neue',Arial,sans-serif;background:#FAFAF8;margin:0;padding:20px}
  .card{max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #E2DDD5}
  .header{background:#0D6E4B;padding:24px 32px}
  .logo{font-size:22px;font-weight:800;color:#fff}
  .logo span{color:#C8952A}
  .body{padding:32px}
  .otp{font-size:36px;font-weight:800;color:#0D6E4B;letter-spacing:4px;margin:16px 0}
  .footer{background:#F3F2EE;padding:20px 32px;font-size:12px;color:#6B6560;text-align:center}
  h2{font-size:22px;color:#1A1714;margin:0 0 8px}
  p{font-size:15px;color:#6B6560;line-height:1.6;margin:8px 0}
</style></head><body>
<div class="card">
  <div class="header"><div class="logo">Aso<span>Link</span></div></div>
  <div class="body">
    <h2>Confirm your order receipt</h2>
    <p>Hi <strong>${guestName}</strong>,</p>
    <p>Use the code below to confirm you've received your Aso-Ebi fabric:</p>
    <div class="otp">${otp}</div>
    <p>This code expires in <strong>10 minutes</strong> and can only be used once.</p>
    <p style="font-size:13px;color:#6B6560">If you didn't request this, please ignore this email.</p>
  </div>
  <div class="footer">
    AsoLink · Lagos, Nigeria · <a href="mailto:hello@asolink.ng" style="color:#0D6E4B">hello@asolink.ng</a>
  </div>
</div></body></html>`,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);
    return res.ok;
  } catch (err: any) {
    clearTimeout(timeoutId);
    console.error("[email-otp] Failed:", err.name === "AbortError" ? "Timeout" : err.message);
    return false;
  }
}

export async function POST(request: NextRequest) {
  const ip = getClientIP(request);

  // Rate limit: 3 OTP requests per IP per 10 minutes
  const { allowed } = rateLimit(`send-otp:${ip}`, 3, 10 * 60 * 1000);
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many OTP requests. Please wait before trying again." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const result = schema.safeParse(body);
  if (!result.success) {
    return NextResponse.json({ error: "Invalid order ID" }, { status: 422 });
  }

  const { order_id } = result.data;
  const admin = createAdminClient();

  // Fetch order — allow if status is "paid" or "dispatched"
  const { data: order } = await admin
    .from("orders")
    .select("id, guest_phone, guest_email, guest_name, status")
    .eq("id", order_id)
    .single();

  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const allowedStatuses = ["paid", "dispatched"];
  if (!allowedStatuses.includes(order.status)) {
    return NextResponse.json(
      { error: "Order cannot be confirmed at this stage" },
      { status: 400 }
    );
  }

  // Must have email to send OTP
  if (!order.guest_email) {
    return NextResponse.json(
      { error: "No email on file for this order. Please contact support." },
      { status: 400 }
    );
  }

  // Also rate limit per order to prevent OTP spam
  const { allowed: orderAllowed } = rateLimit(`send-otp-order:${order_id}`, 3, 10 * 60 * 1000);
  if (!orderAllowed) {
    return NextResponse.json(
      { error: "Too many OTP requests for this order." },
      { status: 429 }
    );
  }

  // Generate secure 6-digit OTP
  const otp = String(crypto.randomInt(100000, 999999));
  const otpHash = crypto.createHash("sha256").update(otp).digest("hex");
  const phoneHash = crypto.createHash("sha256").update(order.guest_phone).digest("hex");

  // Store hashed OTP (expires in 10 minutes)
  await admin.from("otps").insert({
    phone_hash: phoneHash,
    otp_hash: otpHash,
    order_id,
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  });

  // Send OTP via EMAIL (fire and forget — don't block response)
  sendEmailOTP({
    to: order.guest_email,
    otp,
    guestName: order.guest_name || "Guest",
  }).catch((err: Error) => console.error("[send-otp] Email failed:", err));

  return NextResponse.json({ success: true });
}