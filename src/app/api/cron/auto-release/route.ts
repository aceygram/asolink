// ============================================================
// GET /api/cron/auto-release
// Runs daily at 8am UTC via Vercel Cron.
//
// TWO release rules:
//
// Rule A — 14 days after dispatch, no guest confirmation:
//   Status = dispatched AND dispatched_at <= 14 days ago
//   → Guest likely received fabric but didn't tap confirm
//   → Release NET escrow to host balance
//
// Rule B — 21 days after event deadline, order never dispatched:
//   Status = paid/confirmed AND event.deadline <= 21 days ago
//   → Release NET escrow to host balance
//
// Rule C — Disputed orders are NEVER auto-released (admin must resolve)
//
// ESCROW NOTE: funds enter escrow as NET (gross minus fee).
// The RPC must receive the same NET amount — passing gross would
// credit the fee amount twice into total_earnings.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { calculatePlatformFee } from "@/lib/paystack";
import { sendAdminAlert } from "@/lib/termii";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const now = new Date();

  // ── Rule A: Dispatched 14+ days ago, no guest confirmation ──
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString();

  const { data: dispatchedOrders } = await admin
    .from("orders")
    .select("id, amount_paid, event_id, guest_name, dispatched_at")
    .eq("status", "dispatched")
    .lte("dispatched_at", fourteenDaysAgo)
    .is("received_at", null);

  // ── Rule B: Never dispatched, 21 days after event deadline ──
  const twentyOneDaysAgo = new Date(now.getTime() - 21 * 24 * 60 * 60 * 1000).toISOString();

  const { data: oldEvents } = await admin
    .from("events")
    .select("id, host_id, deadline")
    .lte("deadline", twentyOneDaysAgo)
    .in("status", ["active", "closed", "completed"]);

  let neverDispatchedOrders: Array<{
    id: string; amount_paid: number; event_id: string; guest_name: string;
  }> = [];

  if (oldEvents && oldEvents.length > 0) {
    const oldEventIds = oldEvents.map((e) => e.id);
    const { data: stuckOrders } = await admin
      .from("orders")
      .select("id, amount_paid, event_id, guest_name")
      .in("event_id", oldEventIds)
      .in("status", ["paid", "confirmed"])
      .is("dispatched_at", null);
    neverDispatchedOrders = stuckOrders ?? [];
  }

  const allToRelease = [
    ...(dispatchedOrders ?? []).map((o) => ({ ...o, rule: "A" as const })),
    ...neverDispatchedOrders.map((o) => ({ ...o, rule: "B" as const })),
  ];

  if (allToRelease.length === 0) {
    return NextResponse.json({
      success: true,
      released: 0,
      message: "No orders eligible for auto-release",
    });
  }

  // ── Pre-fetch host subscription tiers in one query ─────────
  // Needed to calculate the correct net amount per order.
  // Group orders by event first to get host IDs, then fetch all tiers.
  const eventIds = Array.from(new Set(allToRelease.map((o) => o.event_id)));
  const { data: events } = await admin
    .from("events")
    .select("id, host_id")
    .in("id", eventIds);

  const hostIds = Array.from(new Set((events ?? []).map((e) => e.host_id)));
  const { data: hosts } = await admin
    .from("hosts")
    .select("id, subscription_tier")
    .in("id", hostIds);

  // Build lookup maps
  const eventHostMap = new Map((events ?? []).map((e) => [e.id, e.host_id]));
  const hostTierMap = new Map(
    (hosts ?? []).map((h) => [h.id, h.subscription_tier as "free" | "premium" | "pro"])
  );

  let released = 0;
  let failed = 0;

  for (const order of allToRelease) {
    try {
      const { error: updateError } = await admin
        .from("orders")
        .update({ status: "delivered", received_at: now.toISOString() })
        .eq("id", order.id)
        .in("status", ["dispatched", "paid", "confirmed"]); // idempotency guard

      if (updateError) {
        console.error(`[auto-release] Failed to update order ${order.id}:`, updateError.message);
        failed++;
        continue;
      }

      const hostId = eventHostMap.get(order.event_id);
      if (!hostId) {
        console.error(`[auto-release] No host found for event ${order.event_id}`);
        failed++;
        continue;
      }

      // ── Calculate net amount ─────────────────────────────
      // Fee was deducted when funds entered pending_earnings in the webhook.
      // Release the same NET amount so total_earnings receives exactly
      // what was put into escrow — no more, no less.
      const tier = hostTierMap.get(hostId) ?? "free";
      const feeKobo = calculatePlatformFee(order.amount_paid, tier);
      const netAmountKobo = order.amount_paid - feeKobo;

      const { error: rpcError } = await admin.rpc("release_pending_to_earnings", {
        host_id: hostId,
        amount: netAmountKobo,   // ← net, not gross
      });

      if (rpcError) {
        console.error(`[auto-release] RPC error for order ${order.id}:`, rpcError.message);
        failed++;
        continue;
      }

      released++;
      console.log(
        `[auto-release] Rule ${order.rule}: Released order ${order.id} ` +
        `(${order.guest_name}) | Gross: ₦${(order.amount_paid / 100).toLocaleString()} | ` +
        `Fee: ₦${(feeKobo / 100).toLocaleString()} | Net: ₦${(netAmountKobo / 100).toLocaleString()}`
      );
    } catch (err) {
      console.error(`[auto-release] Unexpected error for order ${order.id}:`, err);
      failed++;
    }
  }

  if (released > 0) {
    sendAdminAlert({
      message: `Auto-release: ${released} released, ${failed} failed. Rule A: ${(dispatchedOrders ?? []).length}, Rule B: ${neverDispatchedOrders.length}.`,
    }).catch(console.error);
  }

  return NextResponse.json({
    success: true,
    released,
    failed,
    rule_a_eligible: (dispatchedOrders ?? []).length,
    rule_b_eligible: neverDispatchedOrders.length,
    timestamp: now.toISOString(),
  });
}