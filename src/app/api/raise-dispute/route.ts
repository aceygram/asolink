// POST /api/raise-dispute. The private order link identifies the guest.
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { emailAdminNewDispute } from "@/lib/email";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import { z } from "zod";

const schema = z.object({ order_id: z.string().uuid() });
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: NextRequest) {
  try {
    const { allowed } = rateLimit(`dispute:${getClientIP(request)}`, 5, 60 * 60 * 1000);
    if (!allowed) return fail("Too many requests. Try again later.", 429);

    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail("Invalid order", 422);

    const admin = createAdminClient();
    const { data: order, error } = await admin.from("orders")
      .update({ status: "disputed" })
      .eq("id", parsed.data.order_id)
      .in("status", ["paid", "confirmed", "dispatched"])
      .select("id, guest_name, amount_paid, event_id")
      .maybeSingle();
    if (error) {
      console.error("[raise-dispute]", error.message);
      return fail("Could not raise the dispute", 500);
    }
    if (!order) return fail("This order cannot be disputed", 409);

    const { data: event } = await admin.from("events").select("title").eq("id", order.event_id).single();
    await emailAdminNewDispute({
      guestName: order.guest_name,
      eventTitle: event?.title ?? "Event",
      orderId: order.id,
      amount: order.amount_paid,
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[raise-dispute]", err instanceof Error ? err.message : err);
    return fail("Internal server error", 500);
  }
}
