// ============================================================
// GET /api/cron/webhook-health
// Runs hourly via Vercel Cron.
// Checks for orders stuck in "pending" for more than 30 minutes
// after payment should have been confirmed — signs the webhook
// is broken. Attempts self-healing via Paystack direct verify,
// then alerts admin via SMS if failures exceed threshold.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { sendAdminAlert } from "@/lib/termii";

export const dynamic = "force-dynamic";

// If more than this many orders are stuck, alert admin
const ALERT_THRESHOLD = 3;

export async function GET(request: NextRequest) {
  // Verify Vercel cron secret
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();

  // Find orders stuck in pending for > 30 minutes
  // These should have been resolved by the webhook
  const { data: stuckOrders, error } = await admin
    .from("orders")
    .select("id, paystack_reference, amount_paid, created_at, event_id")
    .eq("status", "pending")
    .lt("created_at", thirtyMinutesAgo)
    .limit(20);

  if (error) {
    console.error("[cron/webhook-health] DB error:", error.message);
    return NextResponse.json({ error: "DB error" }, { status: 500 });
  }

  if (!stuckOrders || stuckOrders.length === 0) {
    return NextResponse.json({ healthy: true, stuck_orders: 0 });
  }

  let healed = 0;
  let stillStuck = 0;

  // Try to self-heal each stuck order via Paystack direct verify
  for (const order of stuckOrders) {
    if (!process.env.PAYSTACK_SECRET_KEY) break;

    try {
      const psRes = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(order.paystack_reference)}`,
        {
          headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
          next: { revalidate: 0 },
        }
      );
      const psData = await psRes.json();

      if (psData.status && psData.data?.status === "success") {
        const amountPaid = psData.data.amount as number;

        // Update order to paid
        await admin
          .from("orders")
          .update({ status: "paid", amount_paid: amountPaid })
          .eq("id", order.id)
          .eq("status", "pending");

        // Credit host earnings
        const { data: event } = await admin
          .from("events")
          .select("host_id")
          .eq("id", order.event_id)
          .single();

        if (event) {
          const fee = Math.round(amountPaid * 0.03);
          await admin.rpc("increment_host_earnings", {
            host_id: event.host_id,
            amount: amountPaid - fee,
          });
          await admin.from("transactions").insert([
            { order_id: order.id, host_id: event.host_id, type: "payment_in", amount: amountPaid, paystack_reference: order.paystack_reference, status: "success" },
            { order_id: order.id, host_id: event.host_id, type: "fee", amount: fee, paystack_reference: `FEE-${order.paystack_reference}`, status: "success" },
          ]);
        }

        healed++;
        console.log(`[cron/webhook-health] Self-healed order ${order.id}`);
      } else if (psData.data?.status === "abandoned" || psData.data?.status === "failed") {
        // Payment genuinely failed — clean up the pending order
        await admin.from("orders").update({ status: "refunded" }).eq("id", order.id);
        healed++;
      } else {
        stillStuck++;
      }
    } catch (err) {
      console.error(`[cron/webhook-health] Error healing order ${order.id}:`, err);
      stillStuck++;
    }
  }

  // Alert admin if too many orders are still stuck (webhook likely broken)
  if (stillStuck >= ALERT_THRESHOLD) {
    await sendAdminAlert({
      message: `${stillStuck} payments stuck in pending for 30+ mins. Webhook may be broken. Check Paystack + Vercel logs.`,
    }).catch(console.error);
    console.error(`[cron/webhook-health] ALERT: ${stillStuck} orders still stuck after healing attempt`);
  }

  return NextResponse.json({
    healthy: stillStuck === 0,
    total_stuck: stuckOrders.length,
    healed,
    still_stuck: stillStuck,
    timestamp: new Date().toISOString(),
  });
}
