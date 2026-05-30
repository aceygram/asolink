// ============================================================
// POST /api/confirm-receipt
// Guest verifies OTP to confirm fabric received.
// On success:
//   1. OTP marked used
//   2. Order → "delivered"
//   3. Escrow released: pending_earnings → total_earnings
//   4. Host emailed (awaited before response)
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { emailHostFundsReleased } from "@/lib/email";
import { z } from "zod";
import crypto from "crypto";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import { koboToNaira } from "@/utils/formatters";

const schema = z.object({
  order_id: z.string().uuid(),
  otp: z.string().length(6),
});

interface AdminClientWithAuth {
  auth?: {
    admin?: {
      getUserById: (id: string) => Promise<{
        data?: { user?: { email?: string | null } | null } | null;
        error?: { message: string } | null;
      }>;
    };
  };
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIP(request);
    const { allowed } = rateLimit(`confirm-receipt:${ip}`, 10, 60 * 60 * 1000);
    if (!allowed) {
      return NextResponse.json({ error: "Too many attempts" }, { status: 429 });
    }

    let body: unknown;
    try { body = await request.json(); }
    catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

    const result = schema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 422 });
    }

    const { order_id, otp } = result.data;
    const admin = createAdminClient();

    // ── Fetch latest unused OTP ────────────────────────────
    const { data: otpRecord } = await admin
      .from("otps")
      .select("id, otp_hash, expires_at, used")
      .eq("order_id", order_id)
      .eq("used", false)
      .order("created_at", { ascending: false })
      .limit(1)
      .single();

    if (!otpRecord) {
      return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 400 });
    }

    if (new Date(otpRecord.expires_at) < new Date()) {
      return NextResponse.json(
        { error: "OTP has expired. Request a new one." },
        { status: 400 }
      );
    }

    // ── Constant-time comparison ───────────────────────────
    const inputHash = crypto.createHash("sha256").update(otp).digest("hex");
    const validHash = Buffer.from(otpRecord.otp_hash, "hex");
    const inputHashBuf = Buffer.from(inputHash, "hex");

    if (
      validHash.length !== inputHashBuf.length ||
      !crypto.timingSafeEqual(validHash, inputHashBuf)
    ) {
      return NextResponse.json({ error: "Invalid OTP" }, { status: 400 });
    }

    // ── Mark OTP used ──────────────────────────────────────
    await admin.from("otps").update({ used: true }).eq("id", otpRecord.id);

    // ── Update order → delivered ───────────────────────────
    const { data: order, error: orderUpdateError } = await admin
      .from("orders")
      .update({ status: "delivered", received_at: new Date().toISOString() })
      .eq("id", order_id)
      .eq("status", "dispatched")
      .select("event_id, amount_paid, guest_name, size, delivery_type")
      .single();

    if (orderUpdateError || !order) {
      console.error("[confirm-receipt] Order update error:", orderUpdateError?.message);
      return NextResponse.json(
        { error: "Order not found or cannot be confirmed at this stage" },
        { status: 400 }
      );
    }

    // ── Fetch event + host ─────────────────────────────────
    const { data: event } = await admin
      .from("events")
      .select("host_id, title")
      .eq("id", order.event_id)
      .single();

    if (!event) {
      console.error("[confirm-receipt] Event not found for order:", order_id);
      // Delivery confirmed — return success even if email can't send
      return NextResponse.json({ success: true });
    }

    const { data: host } = await admin
      .from("hosts")
      .select("full_name, total_earnings")
      .eq("id", event.host_id)
      .single();

    // ── Release escrow ─────────────────────────────────────
    const { error: rpcError } = await admin.rpc("release_pending_to_earnings", {
      host_id: event.host_id,
      amount: order.amount_paid,
    });
    if (rpcError) console.error("[confirm-receipt] RPC error:", rpcError.message);

    // ── Email host — awaited before response ───────────────
    // Must be awaited — same reason as mark-dispatched.
    // Fire-and-forget .catch() gets killed by Vercel before TLS completes.
    try {
      const authAdmin = (admin as AdminClientWithAuth).auth?.admin;
      if (authAdmin?.getUserById) {
        const { data: hostUserData } = await authAdmin.getUserById(event.host_id);
        const hostEmail = hostUserData?.user?.email ?? null;

        if (hostEmail) {
          // Re-fetch updated balance after RPC ran
          const { data: updatedHost } = await admin
            .from("hosts")
            .select("total_earnings")
            .eq("id", event.host_id)
            .single();

          await emailHostFundsReleased({
            to: hostEmail,
            hostName: host?.full_name ?? "Host",
            guestName: order.guest_name,
            eventTitle: event.title,
            amountNaira: koboToNaira(order.amount_paid),
            newWithdrawableNaira: koboToNaira(updatedHost?.total_earnings ?? 0),
          });
        } else {
          console.log(`[confirm-receipt] No host email for host ${event.host_id}`);
        }
      }
    } catch (emailErr) {
      // Never block a confirmed delivery over a notification failure
      console.error("[confirm-receipt] Host email failed:", emailErr);
    }

    console.log(`[confirm-receipt] Order ${order_id} delivered, host notified`);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[confirm-receipt] Unexpected error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}