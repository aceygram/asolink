// ============================================================
// POST /api/mark-dispatched
// Host marks an order as dispatched (fabric sent to guest).
// Records dispatched_at which starts the 14-day auto-release clock.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { emailGuestDispatched } from "@/lib/email";
import { z } from "zod";

const schema = z.object({
  order_id: z.string().uuid(),
  tracking_info: z.string().max(200).optional(),
});

export async function POST(request: NextRequest) {
  const supabase = await createServerComponentClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const result = schema.safeParse(body);
  if (!result.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 422 });
  }

  const { order_id, tracking_info } = result.data;
  const admin = createAdminClient();

  const { data: order } = await admin
    .from("orders")
    .select("id, status, guest_name, guest_email, size, event_id, delivery_type")
    .eq("id", order_id)
    .single();

  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const { data: event } = await admin
    .from("events")
    .select("id, host_id, title")
    .eq("id", order.event_id)
    .single();

  if (!event || event.host_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!["paid", "confirmed"].includes(order.status)) {
    return NextResponse.json(
      { error: "Order cannot be marked dispatched at this stage" },
      { status: 400 }
    );
  }

  const { data: changed, error: updateError } = await admin
  .from("orders")
  .update({ status: "dispatched", dispatched_at: new Date().toISOString() })
  .eq("id", order_id)
  .in("status", ["paid", "confirmed"])
  .select("id");

  if (updateError || !changed?.length) {
    return NextResponse.json({ error: "Order could not be dispatched. Refresh and try again." }, { status: 409 });
  }

  // ── Email guest — awaited before response ──────────────────
  // Must be awaited (not fire-and-forget) — Vercel serverless freezes
  // the function the instant NextResponse is returned, killing any
  // in-flight TLS connection to api.resend.com (causes ECONNRESET).
  const hasEmail =
    typeof order.guest_email === "string" &&
    order.guest_email.includes("@") &&
    !order.guest_email.includes("@orders.asolink.ng");

  if (hasEmail) {
    try {
      await emailGuestDispatched({
        to: order.guest_email!,
        guestName: order.guest_name,
        eventTitle: event.title,
        size: order.size,
        orderId: order_id,
        deliveryType: order.delivery_type,
        trackingInfo: tracking_info,
      });
    } catch (err) {
      // Log but never block the response — DB is already updated
      console.error("[mark-dispatched] Guest email failed:", err);
    }
  } else {
    console.log(`[mark-dispatched] No guest email for order ${order_id} — notification skipped`);
  }

  return NextResponse.json({ success: true });
}