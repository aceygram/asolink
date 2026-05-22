// ============================================================
// GET /api/cron/auto-release
// Runs daily at 8am UTC via Vercel Cron.
//
// TWO release rules:
//
// Rule A — 14 days after dispatch, no guest confirmation:
//   Status = dispatched AND dispatched_at <= 14 days ago
//   → Guest likely received fabric but didn't tap confirm
//   → Release escrow to host balance
//
// Rule B — 21 days after event deadline, order never dispatched:
//   Status = paid/confirmed AND event.deadline <= 21 days ago
//   → Host had 3 weeks to send the fabric
//   → Release escrow to host (they fulfilled their obligation)
//   → If host NEVER dispatched, guest can still dispute via admin
//
// Rule C — Disputed orders are NEVER auto-released (admin must resolve)
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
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
  // Use a longer window (21 days after deadline) so hosts have time
  const twentyOneDaysAgo = new Date(now.getTime() - 21 * 24 * 60 * 60 * 1000).toISOString();

  // Fetch events whose deadline was 21+ days ago
  const { data: oldEvents } = await admin
    .from("events")
    .select("id, host_id, deadline")
    .lte("deadline", twentyOneDaysAgo)
    .in("status", ["active", "closed", "completed"]);

  let neverDispatchedOrders: Array<{ id: string; amount_paid: number; event_id: string; guest_name: string }> = [];

  if (oldEvents && oldEvents.length > 0) {
    const oldEventIds = oldEvents.map((e) => e.id);
    const { data: stuckOrders } = await admin
      .from("orders")
      .select("id, amount_paid, event_id, guest_name")
      .in("event_id", oldEventIds)
      .in("status", ["paid", "confirmed"])  // never dispatched
      .is("dispatched_at", null);           // confirmed: never dispatched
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

  let released = 0;
  let failed = 0;

  for (const order of allToRelease) {
    try {
      // Mark as delivered
      const { error: updateError } = await admin
        .from("orders")
        .update({
          status: "delivered",
          received_at: now.toISOString(),
        })
        .eq("id", order.id)
        .in("status", ["dispatched", "paid", "confirmed"]); // idempotency

      if (updateError) {
        console.error(`[auto-release] Failed to update order ${order.id}:`, updateError.message);
        failed++;
        continue;
      }

      // Get host ID from event
      const { data: event } = await admin
        .from("events").select("host_id").eq("id", order.event_id).single();

      if (!event) {
        console.error(`[auto-release] Event not found for order ${order.id}`);
        failed++;
        continue;
      }

      // Release from escrow (pending_earnings) → withdrawable (total_earnings)
      await admin.rpc("release_pending_to_earnings", {
        host_id: event.host_id,
        amount: order.amount_paid,
      });

      released++;
      console.log(
        `[auto-release] Rule ${order.rule}: Released order ${order.id} ` +
        `(${order.guest_name}) — ₦${(order.amount_paid / 100).toLocaleString()}`
      );
    } catch (err) {
      console.error(`[auto-release] Unexpected error for order ${order.id}:`, err);
      failed++;
    }
  }

  // Alert admin of summary
  if (released > 0) {
    sendAdminAlert({
      message: `Auto-release: ${released} orders released (${failed} failed). Rule A: ${(dispatchedOrders ?? []).length}, Rule B: ${neverDispatchedOrders.length}.`,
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
