// ============================================================
// POST /api/initiate-payment
// Public. Creates an order and initialises Paystack payment.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { orderSchema, SIZE_FREEFORM } from "@/utils/validators";
import { initializePayment, generatePaymentReference } from "@/lib/paystack";
import { koboToNaira } from "@/utils/formatters";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import crypto from "crypto";

export async function POST(request: NextRequest) {
  try {
    // ── Parse & validate body ─────────────────────────────
    let body: unknown & { event_id?: string };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const { event_id, ...orderData } = (body ?? {}) as { event_id: string } & Record<string, unknown>;

    if (!event_id || typeof event_id !== "string") {
      return NextResponse.json({ error: "event_id is required" }, { status: 400 });
    }

    const result = orderSchema.safeParse(orderData);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.flatten() },
        { status: 422 }
      );
    }

    const data = result.data;
    const guest_email = data.guest_email || undefined;

    // ── Rate limit: 5 payment attempts per phone per event per hour ──
    const ip = getClientIP(request);
    const phoneHash = crypto.createHash("sha256").update(data.guest_phone).digest("hex");
    const rateLimitKey = `payment:${phoneHash}:${event_id}:${ip}`;
    const { allowed } = rateLimit(rateLimitKey, 5, 60 * 60 * 1000);

    if (!allowed) {
      return NextResponse.json(
        { error: "Too many payment attempts. Please try again in an hour." },
        { status: 429 }
      );
    }

    const admin = createAdminClient();

    // ── Fetch event ───────────────────────────────────────
    const { data: event, error: eventError } = await admin
      .from("events")
      .select("id, title, price_per_unit, delivery_fee, deadline, pickup_address, status, total_slots, slug, price_type, size_options")
      .eq("id", event_id)
      .single();

    if (eventError || !event) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    if (event.status !== "active") {
      return NextResponse.json({ error: "This event is no longer accepting orders" }, { status: 400 });
    }

    if (new Date(event.deadline) < new Date()) {
      return NextResponse.json({ error: "This event's deadline has passed" }, { status: 400 });
    }

    // ── Check slots ───────────────────────────────────────
    if (event.total_slots !== null) {
      const { count: paidCount } = await admin
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("event_id", event_id)
        .in("status", ["paid", "confirmed", "delivered"]);

      if ((paidCount ?? 0) >= event.total_slots) {
        return NextResponse.json({ error: "All slots for this event are taken" }, { status: 400 });
      }
    }

    // ── Calculate total amount ────────────────────────────
    // Prices come from the database; only flexible events use the guest's amount
    const flexible = event.price_type === "flexible";
    const delivering = data.delivery_type === "delivery";

    if (!event.size_options.includes(data.size)) {
      return NextResponse.json({ error: "Choose a size from the list" }, { status: 422 });
    }
    if (data.size === SIZE_FREEFORM && !data.size_yards) {
      return NextResponse.json({ error: "Enter the number of yards" }, { status: 422 });
    }
    const size = data.size === SIZE_FREEFORM ? `Freeform: ${data.size_yards} yards` : data.size;

    if (delivering && (flexible || event.delivery_fee === null)) {
      return NextResponse.json({ error: "Delivery is not available" }, { status: 422 });
    }

    let totalKobo: number = event.price_per_unit;
    if (flexible) {
      totalKobo = Math.round((data.amount_naira ?? 0) * 100);
      if (totalKobo < event.price_per_unit) {
        return NextResponse.json(
          { error: `The minimum amount is ₦${koboToNaira(event.price_per_unit)}` },
          { status: 422 }
        );
      }
    } else if (delivering) {
      totalKobo += event.delivery_fee;
    }

    // ── Generate unique reference ─────────────────────────
    const reference = generatePaymentReference();

    // ── Create pending order ──────────────────────────────
    const { data: order, error: orderError } = await admin
      .from("orders")
      .insert({
        event_id,
        guest_name: data.guest_name,
        guest_phone: data.guest_phone,
        guest_whatsapp: data.guest_whatsapp || data.guest_phone,
        guest_email: (guest_email && guest_email.includes("@") && !guest_email.includes("@orders.asolink.ng"))
          ? guest_email : null,
        size,
        delivery_type: data.delivery_type,
        delivery_address: delivering ? data.delivery_address : null,
        amount_paid: totalKobo,
        paystack_reference: reference,
        status: "pending",
      })
      .select("id")
      .single();

    if (orderError || !order) {
      console.error("[initiate-payment] DB error:", orderError?.message);
      return NextResponse.json({ error: "Failed to create order" }, { status: 500 });
    }

    // ── Initialise Paystack payment ───────────────────────
    // Use a placeholder email format since Paystack requires email
    const guestEmail = (guest_email && guest_email.includes("@"))
      ? guest_email
      : `guest-${order.id.slice(0, 8)}@orders.asolink.ng`;

    const paystackRes = await initializePayment({
      email: guestEmail,
      amount: totalKobo,
      reference,
      metadata: {
        event_id,
        order_id: order.id,
        guest_name: data.guest_name,
        guest_phone: data.guest_phone,
        guest_email: guest_email ?? "",
        size,
        cancel_action: `${process.env.NEXT_PUBLIC_APP_URL}/e/${event.slug}`,
      },
      callback_url: `${process.env.NEXT_PUBLIC_APP_URL}/payment/verify/${reference}`,
    });

    return NextResponse.json({
      success: true,
      order_id: order.id,
      reference,
      authorization_url: paystackRes.data.authorization_url,
      amount_kobo: totalKobo,
      amount_naira: koboToNaira(totalKobo),
    });
  } catch (err) {
    console.error("[initiate-payment] Unexpected error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
