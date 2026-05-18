import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import { emailAdminNewDispute } from "@/lib/email";
import { z } from "zod";

const schema = z.object({ order_id: z.string().uuid() });

export async function POST(request: NextRequest) {
  const ip = getClientIP(request);
  const { allowed } = rateLimit(`raise-dispute:${ip}`, 5, 60 * 60 * 1000);
  if (!allowed) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const result = schema.safeParse(body);
  if (!result.success) return NextResponse.json({ error: "Invalid order ID" }, { status: 422 });

  const { order_id } = result.data;
  const admin = createAdminClient();

  const { data: order } = await admin
    .from("orders")
    .select("id, status, guest_name, amount_paid, event_id")
    .eq("id", order_id)
    .single();

  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  if (!["paid", "confirmed", "dispatched"].includes(order.status)) {
    return NextResponse.json({ error: "Disputes can only be raised on paid orders" }, { status: 400 });
  }

  await admin.from("orders").update({ status: "disputed" }).eq("id", order_id);

  // Get event title for the email
  const { data: event } = await admin
    .from("events").select("title").eq("id", order.event_id).single();

  // Email admin
  emailAdminNewDispute({
    guestName: order.guest_name,
    eventTitle: event?.title ?? "Unknown Event",
    orderId: order_id,
    amount: order.amount_paid,
  }).catch(console.error);

  return NextResponse.json({ success: true });
}
