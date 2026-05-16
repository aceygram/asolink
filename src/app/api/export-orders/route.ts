// GET /api/export-orders?event_id=
// Auth required (host). Returns a CSV of all paid orders for an event.

import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { koboToNaira } from "@/utils/formatters";

export async function GET(request: NextRequest) {
  try {
    const supabase = await createServerComponentClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const eventId = searchParams.get("event_id")?.trim();

    if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) {
      return NextResponse.json({ error: "Invalid event ID" }, { status: 400 });
    }

    const admin = createAdminClient();

    // Verify host owns this event
    const { data: event } = await admin
      .from("events")
      .select("id, title, host_id")
      .eq("id", eventId)
      .single();

    if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
    if (event.host_id !== user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    // Fetch all paid orders
    const { data: orders } = await admin
      .from("orders")
      .select("guest_name, guest_phone, guest_whatsapp, size, delivery_type, delivery_address, amount_paid, status, paystack_reference, created_at")
      .eq("event_id", eventId)
      .in("status", ["paid", "confirmed", "delivered"])
      .order("created_at", { ascending: true });

    if (!orders || orders.length === 0) {
      return NextResponse.json({ error: "No paid orders found for this event" }, { status: 404 });
    }

    // Build CSV
    const headers = [
      "Name", "Phone", "WhatsApp", "Size", "Delivery Type",
      "Delivery Address", "Amount (₦)", "Status", "Reference", "Date",
    ];

    const rows = orders.map((o) => [
      `"${o.guest_name.replace(/"/g, '""')}"`,
      o.guest_phone,
      o.guest_whatsapp,
      `"${o.size}"`,
      o.delivery_type,
      `"${(o.delivery_address ?? "").replace(/"/g, '""')}"`,
      koboToNaira(o.amount_paid).toFixed(0),
      o.status,
      o.paystack_reference,
      new Date(o.created_at).toLocaleDateString("en-NG"),
    ]);

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");

    // Safe filename — strip non-alphanumeric chars
    const safeName = event.title.replace(/[^a-zA-Z0-9 ]/g, "").replace(/\s+/g, "_").slice(0, 50);

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeName}_orders.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[export-orders]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
