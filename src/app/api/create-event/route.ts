import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { createEventSchema } from "@/utils/validators";
import { generateSlug, nairaToKobo } from "@/utils/formatters";
import { rateLimit, getClientIP } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerComponentClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const ip = getClientIP(request);
    const { allowed } = rateLimit(`create-event:${user.id}:${ip}`, 10, 60 * 60 * 1000);
    if (!allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    let rawBody: Record<string, unknown>;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    // Only accept images from this user's own storage folder
    const imagePrefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/fabric-images/${user.id}/`;
    const fabricImageUrl =
      typeof rawBody?.fabric_image_url === "string" &&
      rawBody.fabric_image_url.startsWith(imagePrefix)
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
      .select("verification_status, subscription_tier, full_name")
      .eq("id", user.id)
      .single();

    // KYC is no longer required to create events.
    // Hosts can create and share events freely.
    // Verification is only required when requesting a payout.
    if (!host) {
      return NextResponse.json({ error: "Host profile not found" }, { status: 404 });
    }

    // Free tier: max 1 active event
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

    let slug = generateSlug(data.title);
    for (let i = 0; i < 5; i++) {
      const { data: existing } = await admin
        .from("events")
        .select("id")
        .eq("slug", slug)
        .maybeSingle();
      if (!existing) break;
      slug = generateSlug(data.title);
    }

    const { data: newEvent, error: insertError } = await admin
      .from("events")
      .insert({
        host_id: user.id,
        title: data.title,
        description: data.description ?? null,
        slug,
        fabric_image_url: fabricImageUrl,
        price_type: data.price_type,
        price_per_unit: nairaToKobo(data.price_naira ?? 100),
        delivery_fee:
          data.price_type === "fixed" && data.delivery_enabled && data.delivery_fee_naira !== undefined
            ? nairaToKobo(data.delivery_fee_naira)
            : null,
        deadline: new Date(data.deadline).toISOString(),
        pickup_address: data.pickup_address,
        size_options: data.size_options,
        accent_color: data.accent_color ?? "#0D6E4B",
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

    if (user.email && host.full_name) {
      const { emailHostEventCreated } = await import("@/lib/email");
      try {
        await emailHostEventCreated({
          to: user.email,
          hostName: host.full_name,
          eventTitle: data.title,
          shareUrl,
        });
      } catch (err) {
        console.error("[create-event] Host email failed:", err);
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