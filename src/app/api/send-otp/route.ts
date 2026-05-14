// ============================================================
// POST /api/send-otp
// Generates a 6-digit OTP, hashes it, stores it, and sends
// it via SMS to the guest's phone for receipt confirmation.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { sendOTP } from "@/lib/termii";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import crypto from "crypto";
import { z } from "zod";

const schema = z.object({ order_id: z.string().uuid() });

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

  // Fetch order — only allow if status is "paid"
  const { data: order } = await admin
    .from("orders")
    .select("id, guest_phone, status")
    .eq("id", order_id)
    .single();

  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  if (order.status !== "paid") {
    return NextResponse.json(
      { error: "Order cannot be confirmed at this stage" },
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

  // Send OTP via SMS
  await sendOTP({ phone: order.guest_phone, otp });

  return NextResponse.json({ success: true });
}
