// ============================================================
// PUT /api/update-event
// Auth required (host). Update, close, or reopen an event.
// Emails host on close and reopen actions.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { emailHostEventStatusChanged } from "@/lib/email";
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

interface AdminClientWithAuth {
  auth?: {
    admin?: {
      getUserById: (id: string) => Promise<{
        data?: { user?: { email?: string | null } | null } | null;
        error?: { message: string } | null;
      }>;
    };
  };
}

async function getHostEmail(
  admin: ReturnType<typeof createAdminClient>,
  userId: string
): Promise<string | null> {
  try {
    const authAdmin = (admin as AdminClientWithAuth).auth?.admin;
    if (!authAdmin?.getUserById) return null;
    const { data } = await authAdmin.getUserById(userId);
    return data?.user?.email ?? null;
  } catch { return null; }
}

export async function PUT(request: NextRequest) {
  try {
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
      return NextResponse.json(
        { error: "Validation failed", details: result.error.flatten() },
        { status: 422 }
      );
    }

    const { event_id, action, ...fields } = result.data;
    const admin = createAdminClient();

    // Fetch event — include title and slug for the status-change email
    const { data: event } = await admin
      .from("events")
      .select("id, host_id, status, title, slug, deadline")
      .eq("id", event_id)
      .single();

    if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 });
    if (event.host_id !== user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });



    // Fetch host name for email
    const { data: host } = await admin
      .from("hosts")
      .select("full_name")
      .eq("id", user.id)
      .single();

    const shareUrl = `${process.env.NEXT_PUBLIC_APP_URL}/e/${event.slug}`;

    // ── Close ──────────────────────────────────────────────
    if (action === "close") {
      await admin.from("events").update({ status: "closed" }).eq("id", event_id);

      // Await email — don't fire and forget in serverless
      try {
        const hostEmail = await getHostEmail(admin, user.id);
        if (hostEmail) {
          await emailHostEventStatusChanged({
            to: hostEmail,
            hostName: host?.full_name ?? "Host",
            eventTitle: event.title,
            newStatus: "closed",
            shareUrl,
          });
        }
      } catch (err) {
        console.error("[update-event] Close email failed:", err);
      }

      return NextResponse.json({ success: true, status: "closed" });
    }

    // ── Reopen ─────────────────────────────────────────────
    if (action === "reopen") {
      // Use the provided deadline if given, otherwise fall back to the
      // event's existing deadline already stored in the DB.
      // Only reject if BOTH are absent or in the past.
      const deadlineToUse = fields.deadline
        ? new Date(fields.deadline)
        : new Date((event as unknown as { deadline?: string }).deadline ?? "");

      if (!deadlineToUse || isNaN(deadlineToUse.getTime()) || deadlineToUse < new Date()) {
        return NextResponse.json(
          { error: "The event deadline has passed. Please set a new deadline before reopening." },
          { status: 400 }
        );
      }

      const reopenUpdate: Record<string, unknown> = { status: "active" };
      // If a new deadline was explicitly provided, update it too
      if (fields.deadline) reopenUpdate.deadline = deadlineToUse.toISOString();

      await admin.from("events").update(reopenUpdate).eq("id", event_id);

      try {
        const hostEmail = await getHostEmail(admin, user.id);
        if (hostEmail) {
          await emailHostEventStatusChanged({
            to: hostEmail,
            hostName: host?.full_name ?? "Host",
            eventTitle: event.title,
            newStatus: "active",
            shareUrl,
          });
        }
      } catch (err) {
        console.error("[update-event] Reopen email failed:", err);
      }

      return NextResponse.json({ success: true, status: "active" });
    }

    // ── Update fields ──────────────────────────────────────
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