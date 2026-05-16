// ============================================================
// GET /api/cron/reminders
// Runs daily at 7am (UTC) via Vercel Cron.
// Sends SMS reminders to guests who haven't paid yet,
// for events whose deadline is in the next 24 hours.
//
// SECURITY: Vercel sends CRON_SECRET in Authorization header.
// Never call this manually from untrusted sources.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { notifyGuestDeadlineReminder } from "@/lib/termii";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  // ── Verify this is a genuine Vercel cron call ─────────────
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    console.error("[cron/reminders] CRON_SECRET env var not set");
    return NextResponse.json({ error: "Not configured" }, { status: 500 });
  }

  if (authHeader !== `Bearer ${cronSecret}`) {
    console.warn("[cron/reminders] Unauthorized call — bad secret");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const now = new Date();
  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const in26h = new Date(now.getTime() + 26 * 60 * 60 * 1000);

  // Find active events whose deadline falls in the next 24–26h window
  // The 2h window prevents double-sends if cron drifts slightly
  const { data: events, error: eventsError } = await admin
    .from("events")
    .select("id, title, slug, total_slots, deadline")
    .eq("status", "active")
    .gte("deadline", in24h.toISOString())
    .lte("deadline", in26h.toISOString());

  if (eventsError) {
    console.error("[cron/reminders] Events query error:", eventsError.message);
    return NextResponse.json({ error: "DB error" }, { status: 500 });
  }

  if (!events || events.length === 0) {
    return NextResponse.json({ sent: 0, message: "No events with upcoming deadlines" });
  }

  let totalSent = 0;
  let totalFailed = 0;

  for (const event of events) {
    // Count paid orders to calculate slots left
    const { count: paidCount } = await admin
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("event_id", event.id)
      .in("status", ["paid", "confirmed", "delivered"]);

    const slotsLeft = event.total_slots !== null
      ? event.total_slots - (paidCount ?? 0)
      : null;

    // Fetch all pending (unpaid) orders for this event
    const { data: pendingOrders } = await admin
      .from("orders")
      .select("id, guest_name, guest_phone")
      .eq("event_id", event.id)
      .eq("status", "pending");

    if (!pendingOrders || pendingOrders.length === 0) continue;

    // Send reminder to each unpaid guest
    // Use Promise.allSettled so one failure doesn't stop the rest
    const results = await Promise.allSettled(
      pendingOrders.map((order) =>
        notifyGuestDeadlineReminder({
          phone: order.guest_phone,
          eventTitle: event.title,
          slotsLeft,
          slug: event.slug,
        })
      )
    );

    const sent = results.filter((r) => r.status === "fulfilled" && (r.value as { success: boolean }).success).length;
    const failed = results.length - sent;
    totalSent += sent;
    totalFailed += failed;

    console.log(`[cron/reminders] Event "${event.title}": sent ${sent}, failed ${failed}`);
  }

  return NextResponse.json({
    success: true,
    events_processed: events.length,
    reminders_sent: totalSent,
    reminders_failed: totalFailed,
    timestamp: now.toISOString(),
  });
}
