// GET /api/export-orders?event_id=
// Host only. CSV of an event's paid orders.

import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { koboToNaira } from "@/utils/formatters";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

// Quote every cell. Text starting like a formula is neutralised for Excel
function cell(value: unknown): string {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

// A leading tab makes Excel keep the first 0 of a phone number
const phone = (value: string | null) => `"\t${(value ?? "").replace(/[^0-9+]/g, "")}"`;

export async function GET(request: NextRequest) {
  try {
    const supabase = await createServerComponentClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return fail("Unauthorized", 401);

    const eventId = new URL(request.url).searchParams.get("event_id")?.trim();
    if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) return fail("Invalid event ID", 400);

    const admin = createAdminClient();
    const { data: event } = await admin
      .from("events").select("title, host_id").eq("id", eventId).single();
    if (!event) return fail("Event not found", 404);
    if (event.host_id !== user.id) return fail("Forbidden", 403);

    const { data: orders, error } = await admin
      .from("orders")
      .select("guest_name, guest_phone, guest_whatsapp, size, delivery_type, delivery_address, amount_paid, status, paystack_reference, created_at")
      .eq("event_id", eventId)
      .in("status", ["paid", "confirmed", "dispatched", "delivered", "disputed"])
      .order("created_at", { ascending: true });

    if (error) {
      console.error("[export-orders]", error.message);
      return fail("Could not load orders", 500);
    }
    if (!orders?.length) return fail("No paid orders found for this event", 404);

    const headers = [
      "Name", "Phone", "WhatsApp", "Size", "Delivery Type",
      "Delivery Address", "Amount (₦)", "Status", "Reference", "Date",
    ];
    const rows = orders.map((o) => [
      cell(o.guest_name),
      phone(o.guest_phone),
      phone(o.guest_whatsapp),
      cell(o.size),
      cell(o.delivery_type),
      cell(o.delivery_address),
      cell(koboToNaira(o.amount_paid)),
      cell(o.status),
      cell(o.paystack_reference),
      cell(new Date(o.created_at).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos" })),
    ].join(","));

    // \uFEFF tells Excel the file is UTF-8, so ₦ displays correctly
    const csv = "\uFEFF" + [headers.map(cell).join(","), ...rows].join("\r\n");
    const safeName = event.title.replace(/[^a-zA-Z0-9 ]/g, "").replace(/\s+/g, "_").slice(0, 50) || "event";

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeName}_orders.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[export-orders]", err instanceof Error ? err.message : err);
    return fail("Internal server error", 500);
  }
}