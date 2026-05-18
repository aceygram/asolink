import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { createEventSchema } from "@/utils/validators";
import { generateSlug, nairaToKobo } from "@/utils/formatters";
import { rateLimit, getClientIP } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerComponentClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const ip = getClientIP(request);
    const { allowed } = rateLimit(`create-event:${user.id}:${ip}`, 10, 60 * 60 * 1000);
    if (!allowed) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

    let rawBody: Record<string, unknown>;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    // ── Validate form fields (Zod strips unknown keys, so extract image URL first) ──
    const fabricImageUrl = typeof rawBody.fabric_image_url === "string"
      ? rawBody.fabric_image_url
      : null;

    const result = createEventSchema.safeParse(rawBody);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.flatten() },
        { status: 422 }
      );
    }
    const data = result.data;

    const admin = createAdminClient();
    const { data: host } = await admin
      .from("hosts")
      .select("verification_status, subscription_tier")
      .eq("id", user.id)
      .single();

    if (!host || host.verification_status !== "verified") {
      return NextResponse.json(
        { error: "Complete identity verification before creating events" },
        { status: 403 }
      );
    }

    if (host.subscription_tier === "free") {
      const { count } = await admin
        .from("events")
        .select("id", { count: "exact", head: true })
        .eq("host_id", user.id)
        .eq("status", "active");
      if ((count ?? 0) >= 1) {
        return NextResponse.json(
          { error: "Free tier allows 1 active event. Upgrade to Premium for unlimited events." },
          { status: 403 }
        );
      }
    }

    // ── Generate unique slug ──────────────────────────────
    let slug = generateSlug(data.title);
    for (let i = 0; i < 5; i++) {
      const { data: existing } = await admin
        .from("events").select("id").eq("slug", slug).maybeSingle();
      if (!existing) break;
      slug = generateSlug(data.title);
    }

    // ── Insert — now includes fabric_image_url ────────────
    const { data: newEvent, error: insertError } = await admin
      .from("events")
      .insert({
        host_id: user.id,
        title: data.title,
        description: data.description ?? null,
        slug,
        fabric_image_url: fabricImageUrl,           // ← FIXED: was missing
        price_per_unit: nairaToKobo(data.price_naira),
        delivery_fee: data.delivery_enabled && data.delivery_fee_naira !== undefined
          ? nairaToKobo(data.delivery_fee_naira) : null,
        deadline: new Date(data.deadline).toISOString(),
        pickup_address: data.pickup_address,
        size_options: data.size_options,
        accent_color: data.accent_color ?? '#0D6E4B',
        tagline: data.tagline ?? null,
        total_slots: data.total_slots ?? null,
        status: "active",
      })
      .select("id, slug")
      .single();

    if (insertError || !newEvent) {
      console.error("[create-event] DB error:", insertError?.message);
      return NextResponse.json({ error: "Failed to create event" }, { status: 500 });
    }

    const shareUrl = `${process.env.NEXT_PUBLIC_APP_URL}/e/${newEvent.slug}`;

    // Notify host via email + WhatsApp with the event link
    const { data: hostProfile } = await admin.from("hosts").select("full_name, phone").eq("id", user.id).single();
    if (hostProfile) {
      const { emailHostEventCreated } = await import("@/lib/email");
      const { notifyHostEventCreated } = await import("@/lib/termii");

      emailHostEventCreated({
        to: user.email ?? "",
        hostName: hostProfile.full_name,
        eventTitle: data.title,
        shareUrl,
      }).catch(console.error);

      if (hostProfile.phone) {
        notifyHostEventCreated({
          phone: hostProfile.phone,
          hostName: hostProfile.full_name,
          eventTitle: data.title,
          shareUrl,
        }).catch(console.error);
      }
    }

    return NextResponse.json({
      success: true,
      event_id: newEvent.id,
      slug: newEvent.slug,
      share_url: shareUrl,
    });
  } catch (err) {
    console.error("[create-event] Unexpected error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
