// POST /api/bulk-dispatch
// Host marks ALL paid/confirmed orders for an event as dispatched at once.

import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { z } from "zod";

const schema = z.object({ event_id: z.string().uuid() });

export async function POST(request: NextRequest) {
  const supabase = await createServerComponentClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const result = schema.safeParse(body);
  if (!result.success) return NextResponse.json({ error: "Invalid event ID" }, { status: 422 });

  const { event_id } = result.data;
  const admin = createAdminClient();

  // Verify ownership
  const { data: event } = await admin
    .from("events").select("id, host_id, title").eq("id", event_id).single();

  if (!event || event.host_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Update all paid/confirmed orders to dispatched
  const { data: updated, error: updateError } = await admin
    .from("orders")
    .update({ status: "dispatched" })
    .eq("event_id", event_id)
    .in("status", ["paid", "confirmed"])
    .select("id, guest_name, guest_phone");

  if (updateError) {
    console.error("[bulk-dispatch]", updateError.message);
    return NextResponse.json({ error: "Update failed" }, { status: 500 });
  }

  const count = updated?.length ?? 0;

  // SMS each guest asynchronously
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  if (updated && count > 0) {
    Promise.allSettled(
      updated.map((order) =>
        fetch(`${appUrl}/api/internal/notify`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-internal-key": process.env.CRON_SECRET ?? "" },
          body: JSON.stringify({
            phone: order.guest_phone,
            message: `Hi ${order.guest_name.split(" ")[0]}! Your ${event.title} Aso-Ebi is on its way. Track: ${appUrl}/order/${order.id}`,
          }),
        }).catch(console.error)
      )
    );
  }

  return NextResponse.json({ success: true, dispatched: count });
}
