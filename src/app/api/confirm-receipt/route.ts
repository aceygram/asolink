// ============================================================
// POST /api/confirm-receipt
// Guest verifies their OTP to confirm they received their fabric.
// On success:
//   1. OTP marked as used
//   2. Order status → "delivered"
//   3. Escrow released: pending_earnings → total_earnings (host)
//   4. Host notified by email that funds are now withdrawable
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { z } from "zod";
import crypto from "crypto";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import { koboToNaira } from "@/utils/formatters";

const schema = z.object({
  order_id: z.string().uuid(),
  otp: z.string().length(6),
});

// Typed helper — same pattern as webhook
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

    // ── Rate limit: 10 attempts per IP per hour ────────────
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

    // ── Fetch latest unused OTP for this order ─────────────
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
      return NextResponse.json(
        { error: "OTP has expired. Request a new one." },
        { status: 400 }
      );
    }

    // ── Constant-time OTP comparison ───────────────────────
    // Prevents timing attacks that could reveal valid hashes.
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
    // .eq("status", "dispatched") guards against double-confirmation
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
      // Don't fail the response — delivery is confirmed, escrow release
      // can be handled manually if needed.
      return NextResponse.json({ success: true });
    }

    const { data: host } = await admin
      .from("hosts")
      .select("full_name, total_earnings")
      .eq("id", event.host_id)
      .single();

    // ── Release escrow ─────────────────────────────────────
    // Moves net amount from pending_earnings → total_earnings (withdrawable).
    // The RPC knows the net amount from pending — we pass amount_paid so
    // it can locate the correct escrow record.
    const { error: rpcError } = await admin.rpc("release_pending_to_earnings", {
      host_id: event.host_id,
      amount: order.amount_paid,
    });

    if (rpcError) {
      console.error("[confirm-receipt] RPC error:", rpcError.message);
      // Still return success — order is confirmed. Admin can fix escrow manually.
    }

    // ── Notify host by email ───────────────────────────────
    // Fetch the host's auth email (lives in Supabase Auth, not hosts table)
    try {
      const authAdmin = (admin as AdminClientWithAuth).auth?.admin;
      if (authAdmin?.getUserById) {
        const { data: hostUserData } = await authAdmin.getUserById(event.host_id);
        const hostEmail = hostUserData?.user?.email ?? null;

        if (hostEmail) {
          // Compute new withdrawable balance (current + just-released net)
          // total_earnings is updated by the RPC; re-fetch for accuracy
          const { data: updatedHost } = await admin
            .from("hosts")
            .select("total_earnings")
            .eq("id", event.host_id)
            .single();

          const newWithdrawable = koboToNaira(updatedHost?.total_earnings ?? 0);
          const amountNaira = koboToNaira(order.amount_paid);

          const { emailHostFundsReleased } = await import("@/lib/email");
          emailHostFundsReleased({
            to: hostEmail,
            hostName: host?.full_name ?? "Host",
            guestName: order.guest_name,
            eventTitle: event.title,
            amountNaira,
            newWithdrawableNaira: newWithdrawable,
          }).catch((err) =>
            console.error("[confirm-receipt] Host email failed:", err)
          );
        } else {
          console.log(`[confirm-receipt] No host email for host ${event.host_id}`);
        }
      }
    } catch (emailErr) {
      // Never let email failure block the confirmation response
      console.error("[confirm-receipt] Email lookup crashed:", emailErr);
    }

    console.log(`[confirm-receipt] Order ${order_id} confirmed delivered`);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[confirm-receipt] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}