// POST /api/mark-dispatched
// Host marks an order as dispatched (fabric sent).
// Records dispatched_at timestamp which starts the 14-day release clock.
// Does NOT credit earnings — that happens when guest confirms or after 14 days.

import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { z } from "zod";

const schema = z.object({ order_id: z.string().uuid() });

export async function POST(request: NextRequest) {
  const supabase = await createServerComponentClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const result = schema.safeParse(body);
  if (!result.success) return NextResponse.json({ error: "Invalid order ID" }, { status: 422 });

  const { order_id } = result.data;
  const admin = createAdminClient();

  const { data: order } = await admin
    .from("orders")
    .select("id, status, guest_name, guest_phone, size, event_id")
    .eq("id", order_id).single();

  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  const { data: event } = await admin
    .from("events").select("id, host_id, title").eq("id", order.event_id).single();

  if (!event || event.host_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!["paid", "confirmed"].includes(order.status)) {
    return NextResponse.json({ error: "Order cannot be marked dispatched at this stage" }, { status: 400 });
  }

  // Record dispatched_at — starts the 14-day auto-release clock
  await admin.from("orders").update({
    status: "dispatched",
    dispatched_at: new Date().toISOString(),
  }).eq("id", order_id);

  // Notify guest via SMS (non-blocking)
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const message = `Hi ${order.guest_name.split(" ")[0]}! Your ${event.title} Aso-Ebi (Size: ${order.size}) has been sent. Track: ${appUrl}/order/${order_id}`;

  fetch(`${appUrl}/api/internal/notify`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-internal-key": process.env.CRON_SECRET ?? "" },
    body: JSON.stringify({ phone: order.guest_phone, message }),
  }).catch(console.error);

  return NextResponse.json({ success: true });
}
