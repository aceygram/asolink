// ============================================================
// POST /api/mark-dispatched
// Host marks an order as dispatched (fabric sent to guest).
// Records dispatched_at which starts the 14-day auto-release clock.
// Does NOT credit earnings — that happens when:
//   a) Guest confirms receipt (OTP flow), OR
//   b) 14 days after dispatched_at (auto-release cron)
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { z } from "zod";

const schema = z.object({
  order_id: z.string().uuid(),
  // Optional tracking info (waybill number, courier name, etc.)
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

  // ── Fetch order + guest email ──────────────────────────────
  const { data: order } = await admin
    .from("orders")
    .select("id, status, guest_name, guest_phone, guest_email, size, event_id, delivery_type")
    .eq("id", order_id)
    .single();

  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  // ── Fetch event + verify caller is the host ────────────────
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

  // ── Update order ───────────────────────────────────────────
  const { error: updateError } = await admin
    .from("orders")
    .update({
      status: "dispatched",
      dispatched_at: new Date().toISOString(),
    })
    .eq("id", order_id);

  if (updateError) {
    console.error("[mark-dispatched] Update error:", updateError.message);
    return NextResponse.json({ error: "Failed to update order" }, { status: 500 });
  }

  // ── Notify guest by email ──────────────────────────────────
  // Email is the primary channel. The old implementation sent a raw
  // SMS via api/internal/notify — replaced with emailGuestDispatched.
  // Guest can then click the order link and trigger the OTP receipt flow.
  const hasEmail =
    typeof order.guest_email === "string" &&
    order.guest_email.includes("@") &&
    !order.guest_email.includes("@orders.asolink.ng");

  if (hasEmail) {
    const { emailGuestDispatched } = await import("@/lib/email");
    emailGuestDispatched({
      to: order.guest_email!,
      guestName: order.guest_name,
      eventTitle: event.title,
      size: order.size,
      orderId: order_id,
      deliveryType: order.delivery_type,
      trackingInfo: tracking_info,
    }).catch((err) => console.error("[mark-dispatched] Guest email failed:", err));
  } else {
    // Guest has no email — the 14-day auto-release will handle escrow.
    // Log so admin can follow up if needed.
    console.log(
      `[mark-dispatched] Order ${order_id} has no guest email — dispatched notification skipped`
    );
  }

  return NextResponse.json({ success: true });
}