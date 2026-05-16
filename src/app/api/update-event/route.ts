// PUT /api/update-event
// Auth required (host). Update or close an event.

import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { z } from "zod";
import { nairaToKobo } from "@/utils/formatters";

const schema = z.object({
  event_id: z.string().uuid(),
  action: z.enum(["update", "close", "reopen"]).default("update"),
  title: z.string().trim().min(3).max(100).optional(),
  description: z.string().max(500).nullable().optional(),
  price_naira: z.number().min(100).max(500000).optional(),
  deadline: z.string().optional(),
  pickup_address: z.string().trim().min(5).optional(),
  delivery_enabled: z.boolean().optional(),
  delivery_fee_naira: z.number().min(0).optional(),
  size_options: z.array(z.string()).min(1).optional(),
  total_slots: z.number().int().min(1).max(10000).nullable().optional(),
});

export async function PUT(request: NextRequest) {
  try {
    const supabase = await createServerComponentClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    let body: unknown;
    try { body = await request.json(); }
    catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

    const result = schema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: "Validation failed", details: result.error.flatten() }, { status: 422 });
    }

    const { event_id, action, ...fields } = result.data;
    const admin = createAdminClient();

    // Verify host owns this event
    const { data: event } = await admin
      .from("events").select("id, host_id, status").eq("id", event_id).single();

    if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
    if (event.host_id !== user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    if (action === "close") {
      await admin.from("events").update({ status: "closed" }).eq("id", event_id);
      return NextResponse.json({ success: true, status: "closed" });
    }

    if (action === "reopen") {
      if (new Date(fields.deadline ?? "") < new Date()) {
        return NextResponse.json({ error: "Cannot reopen — deadline has passed" }, { status: 400 });
      }
      await admin.from("events").update({ status: "active" }).eq("id", event_id);
      return NextResponse.json({ success: true, status: "active" });
    }

    // Build update payload from provided fields only
    const updates: Record<string, unknown> = {};
    if (fields.title !== undefined) updates.title = fields.title;
    if (fields.description !== undefined) updates.description = fields.description;
    if (fields.price_naira !== undefined) updates.price_per_unit = nairaToKobo(fields.price_naira);
    if (fields.deadline !== undefined) updates.deadline = new Date(fields.deadline).toISOString();
    if (fields.pickup_address !== undefined) updates.pickup_address = fields.pickup_address;
    if (fields.size_options !== undefined) updates.size_options = fields.size_options;
    if (fields.total_slots !== undefined) updates.total_slots = fields.total_slots;
    if (fields.delivery_enabled !== undefined) {
      updates.delivery_fee = fields.delivery_enabled
        ? nairaToKobo(fields.delivery_fee_naira ?? 0)
        : null;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    await admin.from("events").update(updates).eq("id", event_id);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[update-event]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
