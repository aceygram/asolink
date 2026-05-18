// ============================================================
// GET /api/cron/auto-release
// Runs daily at 8am UTC via Vercel Cron.
// Automatically releases funds to hosts 14 days after deadline
// if guest has not confirmed receipt and no dispute was raised.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();

  // Find paid/confirmed/dispatched orders whose event deadline was 14+ days ago
  // and are NOT in dispute
  const { data: eligibleOrders, error } = await admin
    .from("orders")
    .select("id, amount_paid, event_id, guest_name, events(deadline, host_id, title)")
    .in("status", ["paid", "confirmed", "dispatched"])
    .is("received_at", null)
    .lte("events.deadline", fourteenDaysAgo);

  if (error) {
    console.error("[cron/auto-release] DB error:", error.message);
    return NextResponse.json({ error: "DB error" }, { status: 500 });
  }

  if (!eligibleOrders || eligibleOrders.length === 0) {
    return NextResponse.json({ released: 0, message: "No orders eligible for auto-release" });
  }

  let released = 0;
  let failed = 0;

  for (const order of eligibleOrders) {
    try {
      const eventData = Array.isArray(order.events) ? order.events[0] : order.events;
      if (!eventData) continue;

      // Mark order as delivered
      const { error: updateError } = await admin
        .from("orders")
        .update({ status: "delivered", received_at: new Date().toISOString() })
        .eq("id", order.id)
        .in("status", ["paid", "confirmed", "dispatched"]); // idempotency check

      if (updateError) { failed++; continue; }

      // Credit host earnings
      await admin.rpc("increment_host_earnings", {
        host_id: eventData.host_id,
        amount: order.amount_paid,
      });

      released++;
      console.log(`[cron/auto-release] Released order ${order.id} for host ${eventData.host_id}`);
    } catch (err) {
      console.error(`[cron/auto-release] Error releasing order ${order.id}:`, err);
      failed++;
    }
  }

  // Notify hosts whose orders were auto-released
  if (released > 0) {
    const { sendAdminAlert } = await import("@/lib/termii");
    sendAdminAlert({
      message: `Auto-release complete: ${released} orders released, ${failed} failed.`,
    }).catch(console.error);
  }

  return NextResponse.json({
    success: true,
    released,
    failed,
    total_checked: eligibleOrders.length,
    timestamp: new Date().toISOString(),
  });
}
