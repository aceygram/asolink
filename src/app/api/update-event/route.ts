// PUT /api/update-event
// Host only. Update, close, or reopen an event.

import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { emailHostEventStatusChanged } from "@/lib/email";
import { nairaToKobo } from "@/utils/formatters";
import { SIZE_WOMEN, SIZE_MEN, SIZE_FREEFORM } from "@/utils/validators";
import { z } from "zod";

const SIZES = [SIZE_WOMEN, SIZE_MEN, SIZE_FREEFORM];

const schema = z.object({
  event_id: z.string().uuid(),
  action: z.enum(["update", "close", "reopen"]).default("update"),
  title: z.string().trim().min(3).max(100).optional(),
  description: z.string().max(500).nullable().optional(),
  price_type: z.enum(["fixed", "flexible"]).optional(),
  price_naira: z.number().min(100).max(500000).optional(),
  deadline: z.string().refine((d) => new Date(d) > new Date(), "Deadline must be in the future").optional(),
  pickup_address: z.string().trim().min(5).max(300).optional(),
  delivery_enabled: z.boolean().optional(),
  delivery_fee_naira: z.number().min(0).max(500000).optional(),
  size_options: z.array(z.string().refine((s) => SIZES.includes(s), "Unknown size")).min(1).max(3).optional(),
  total_slots: z.number().int().min(1).max(10000).nullable().optional(),
});

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function PUT(request: NextRequest) {
  try {
    const supabase = await createServerComponentClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return fail("Unauthorized", 401);

    let body: unknown;
    try { body = await request.json(); }
    catch { return fail("Invalid JSON", 400); }

    const result = schema.safeParse(body);
    if (!result.success) return fail(result.error.issues[0]?.message ?? "Validation failed", 422);

    const { event_id, action, ...fields } = result.data;
    const admin = createAdminClient();

    const { data: event } = await admin
      .from("events")
      .select("id, host_id, title, slug, deadline, price_type")
      .eq("id", event_id)
      .single();

    if (!event) return fail("Event not found", 404);
    if (event.host_id !== user.id) return fail("Forbidden", 403);

    const { data: host } = await admin
      .from("hosts")
      .select("full_name, subscription_tier")
      .eq("id", user.id)
      .single();

    const save = async (updates: Record<string, unknown>) => {
      const { error } = await admin.from("events").update(updates)
        .eq("id", event_id).eq("host_id", user.id);
      if (error) console.error("[update-event] Save failed:", error.message);
      return !error;
    };

    // ── Close / reopen ─────────────────────────────────────
    if (action !== "update") {
      const status = action === "close" ? "closed" : "active";

      if (action === "reopen") {
        const deadline = new Date(fields.deadline ?? event.deadline);
        if (!(deadline > new Date())) {
          return fail("The deadline has passed. Set a new deadline before reopening.", 400);
        }
        // Free tier: reopening must not give a second active event
        if (host?.subscription_tier === "free") {
          const { count } = await admin
            .from("events")
            .select("id", { count: "exact", head: true })
            .eq("host_id", user.id).eq("status", "active").neq("id", event_id);
          if ((count ?? 0) >= 1) return fail("Free tier allows 1 active event.", 403);
        }
      }

      if (!(await save({ status }))) return fail("Could not update the event", 500);

      try {
        if (user.email) {
          await emailHostEventStatusChanged({
            to: user.email,
            hostName: host?.full_name ?? "Host",
            eventTitle: event.title,
            newStatus: status,
            shareUrl: `${process.env.NEXT_PUBLIC_APP_URL}/e/${event.slug}`,
          });
        }
      } catch (err) {
        console.error("[update-event] Email failed:", err);
      }

      return NextResponse.json({ success: true, status });
    }

    // ── Update fields ──────────────────────────────────────
    const updates: Record<string, unknown> = {};
    for (const key of ["title", "description", "pickup_address", "size_options", "total_slots"] as const) {
      if (fields[key] !== undefined) updates[key] = fields[key];
    }
    if (fields.deadline) updates.deadline = new Date(fields.deadline).toISOString();

    const priceType = fields.price_type ?? event.price_type;
    if (fields.price_type) updates.price_type = fields.price_type;
    if (fields.price_naira !== undefined) updates.price_per_unit = nairaToKobo(fields.price_naira);

    if (priceType === "flexible") {
      // Blank minimum means ₦100, and freeform never has delivery
      if (fields.price_type && fields.price_naira === undefined) updates.price_per_unit = nairaToKobo(100);
      updates.delivery_fee = null;
    } else {
      if (event.price_type === "flexible" && fields.price_naira === undefined) {
        return fail("Enter a price", 422);
      }
      if (fields.delivery_enabled !== undefined) {
        updates.delivery_fee = fields.delivery_enabled
          ? nairaToKobo(fields.delivery_fee_naira ?? 0)
          : null;
      }
    }

    if (Object.keys(updates).length === 0) return fail("No fields to update", 400);
    if (!(await save(updates))) return fail("Could not save changes", 500);

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[update-event]", err);
    return fail("Internal server error", 500);
  }
}