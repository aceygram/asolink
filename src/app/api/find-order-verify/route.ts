// ============================================================
// POST /api/find-order-verify
// Verifies the OTP sent by /api/find-order and returns
// the guest's full order list with event details.
//
// Security:
//  - Rate limited: 10 attempts per IP per hour
//  - Constant-time hash comparison (timing-safe)
//  - OTP marked used immediately after first successful verification
//  - email never stored in response — only used to query orders
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import crypto from "crypto";
import { z } from "zod";
import { koboToNaira } from "@/utils/formatters";

const schema = z.object({
  email: z.string().email().toLowerCase(),
  otp: z.string().length(6),
});

export async function POST(request: NextRequest) {
  const ip = getClientIP(request);
  const { allowed } = rateLimit(`find-order-verify:${ip}`, 10, 60 * 60 * 1000);
  if (!allowed) {
    return NextResponse.json({ error: "Too many attempts" }, { status: 429 });
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }

  const result = schema.safeParse(body);
  if (!result.success) {
    return NextResponse.json({ error: "Validation failed" }, { status: 422 });
  }

  const { email, otp } = result.data;
  const emailHash = crypto.createHash("sha256").update(email).digest("hex");
  const admin = createAdminClient();

  // ── Find latest unused OTP for this email ─────────────────
  // order_id IS NULL distinguishes find-order OTPs from receipt OTPs
  const { data: otpRecord } = await admin
    .from("otps")
    .select("id, otp_hash, expires_at, used")
    .eq("phone_hash", emailHash)
    .is("order_id", null)
    .eq("used", false)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();

  if (!otpRecord) {
    return NextResponse.json(
      { error: "Invalid or expired code. Request a new one." },
      { status: 400 }
    );
  }

  if (new Date(otpRecord.expires_at) < new Date()) {
    return NextResponse.json(
      { error: "Code has expired. Request a new one." },
      { status: 400 }
    );
  }

  // ── Constant-time OTP comparison ──────────────────────────
  const { data: canTry, error: tryError } = await admin.rpc("use_otp_attempt", {
    p_id: otpRecord.id,
  });
  if (tryError || !canTry) {
    return NextResponse.json({ error: "Too many wrong codes. Request a new one." }, { status: 429 });
  }
  const inputHash = crypto.createHash("sha256").update(otp).digest("hex");
  const validBuf = Buffer.from(otpRecord.otp_hash, "hex");
  const inputBuf = Buffer.from(inputHash, "hex");

  if (validBuf.length !== inputBuf.length || !crypto.timingSafeEqual(validBuf, inputBuf)) {
    return NextResponse.json({ error: "Incorrect code" }, { status: 400 });
  }

  // ── Mark OTP used ──────────────────────────────────────────
  await admin.from("otps").update({ used: true }).eq("id", otpRecord.id);

  // ── Fetch all orders for this email ──────────────────────
  const { data: orders } = await admin
    .from("orders")
    .select(`
      id, guest_name, size, delivery_type, amount_paid, status,
      created_at, received_at, checkout_url,
      events ( id, title, slug, pickup_address, deadline, status )
    `)
    .eq("guest_email", email)
    .not("guest_email", "like", "%@orders.asolink.ng")
    .in("status", ["pending", "paid", "confirmed", "dispatched", "delivered", "disputed", "refunded"])
    .order("created_at", { ascending: false })
    .limit(20);

  if (!orders) {
    return NextResponse.json({ success: true, orders: [] });
  }

  // ── Shape response ────────────────────────────────────────
  type RawEvent = { id: string; title: string; slug: string; pickup_address: string; deadline: string; status: string } | null;
  const eventOf = (o: { events: unknown }) => o.events as RawEvent;
  // Hide unpaid copies for events already paid, and show one unpaid order per event
  const seen = new Set(
    orders.filter((o) => o.status !== "pending" && o.status !== "refunded").map((o) => eventOf(o)?.id)
  );
  const visible = orders.filter((o) => {
    if (o.status !== "pending") return true;
    const e = eventOf(o);
    if (!e || seen.has(e.id) || e.status !== "active" || new Date(e.deadline) < new Date()) return false;
    seen.add(e.id);
    return true;
  });
  const shaped = visible.map((o) => {
    const event = (o.events as unknown as RawEvent);
    return {
      id: o.id,
      size: o.size,
      delivery_type: o.delivery_type,
      amount_naira: koboToNaira(o.amount_paid),
      status: o.status,
      created_at: o.created_at,
      received_at: o.received_at,
      event_title: event?.title ?? "—",
      event_slug: event?.slug ?? "",
      event_deadline: event?.deadline ?? "",
      pickup_address: event?.pickup_address ?? "",
      checkout_url: o.status === "pending" ? o.checkout_url : null,
    };
  });

  return NextResponse.json({ success: true, orders: shaped });
}