import { notFound } from "next/navigation";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase-server";
import { formatNaira, formatDeadlineCountdown, formatDate } from "@/utils/formatters";
import type { Metadata } from "next";
import EventCheckoutForm from "./EventCheckoutForm";
import { MapPin, Calendar, Clock, Package } from "lucide-react";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const admin = createAdminClient();
  const { data } = await admin
    .from("events")
    .select("title, price_per_unit")
    .eq("slug", slug)
    .eq("status", "active")
    .single();

  if (!data) return { title: "Event Not Found" };

  return {
    title: `${data.title} – Aso-Ebi`,
    description: `Pay for your Aso-Ebi fabric. ${formatNaira(data.price_per_unit)} per unit.`,
  };
}

async function getEvent(slug: string) {
  const admin = createAdminClient();

  // ── Step 1: Fetch event (no join — host_id FK points to auth.users, not hosts) ──
  const { data: event, error } = await admin
    .from("events")
    .select(
      "id, title, slug, description, fabric_image_url, price_per_unit, delivery_fee, deadline, pickup_address, size_options, status, total_slots, host_id"
    )
    .eq("slug", slug)
    .eq("status", "active")
    .single();

  if (error) {
    console.error("[event-page] query error:", error.message, "| slug:", slug);
  }

  if (!event) return null;

  // ── Step 2: Fetch host name separately ──
  const { data: host } = await admin
    .from("hosts")
    .select("full_name")
    .eq("id", event.host_id)
    .single();

  // ── Step 3: Count paid orders for slot availability ──
  const { count: paidCount } = await admin
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("event_id", event.id)
    .in("status", ["paid", "confirmed", "delivered"]);

  return {
    event: { ...event, hostName: host?.full_name ?? "Host" },
    paidCount: paidCount ?? 0,
  };
}

export default async function EventPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const result = await getEvent(slug);

  if (!result) notFound();

  const { event, paidCount } = result;
  const countdown = formatDeadlineCountdown(event.deadline);
  const slotsLeft = event.total_slots !== null ? event.total_slots - paidCount : null;
  const isSoldOut = slotsLeft !== null && slotsLeft <= 0;

  return (
    <div className="min-h-screen bg-surface">
      {/* Header */}
      <div className="bg-white border-b border-border">
        <div className="max-w-2xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link href="/" className="font-display text-lg font-bold text-brand-green">
            Aso<span className="text-brand-gold">Link</span>
          </Link>
          <span className="text-xs text-text-muted">Secure payments by Paystack</span>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        {/* Fabric image */}
        {event.fabric_image_url && (
          <div className="rounded-2xl overflow-hidden aspect-[16/9] bg-surface-2 border border-border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={event.fabric_image_url}
              alt={`${event.title} fabric`}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        {/* Event info */}
        <div className="card p-6 space-y-4">
          <div>
            <div className="text-xs font-medium text-text-muted uppercase tracking-wide mb-1">
              Hosted by {event.hostName}
            </div>
            <h1 className="font-display text-2xl md:text-3xl font-bold text-text leading-tight">
              {event.title}
            </h1>
            {event.description && (
              <p className="text-text-muted mt-2 text-sm leading-relaxed">{event.description}</p>
            )}
          </div>

          {/* Price */}
          <div className="flex items-end gap-3 flex-wrap">
            <div className="font-display text-4xl font-bold text-brand-green">
              {formatNaira(event.price_per_unit)}
            </div>
            <div className="text-text-muted text-sm pb-1">per unit</div>
            {event.delivery_fee !== null && (
              <div className="text-sm text-text-muted pb-1">
                +{" "}
                {event.delivery_fee === 0
                  ? "free delivery"
                  : `${formatNaira(event.delivery_fee)} delivery`}
              </div>
            )}
          </div>

          {/* Status pills */}
          <div className="flex flex-wrap gap-3">
            <div
              className={`flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-xl font-medium ${
                countdown.isPast
                  ? "bg-gray-100 text-gray-600"
                  : countdown.isUrgent
                  ? "bg-amber-50 text-amber-700"
                  : "bg-green-50 text-green-700"
              }`}
            >
              <Clock size={14} />
              {countdown.text}
            </div>

            <div className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-xl bg-surface-2 text-text-muted">
              <Calendar size={14} />
              Deadline: {formatDate(event.deadline)}
            </div>

            {slotsLeft !== null && (
              <div
                className={`flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-xl font-medium ${
                  slotsLeft <= 5 ? "bg-red-50 text-red-700" : "bg-surface-2 text-text-muted"
                }`}
              >
                <Package size={14} />
                {slotsLeft} {slotsLeft === 1 ? "slot" : "slots"} left
              </div>
            )}
          </div>

          {/* Pickup */}
          <div className="flex items-start gap-2 text-sm text-text-muted border-t border-border pt-4">
            <MapPin size={14} className="mt-0.5 shrink-0 text-brand-green" />
            <span>
              <strong className="text-text">Pickup:</strong> {event.pickup_address}
            </span>
          </div>
        </div>

        {/* Checkout / closed states */}
        {countdown.isPast ? (
          <div className="card p-8 text-center">
            <div className="text-4xl mb-4">⏰</div>
            <h2 className="font-display text-xl font-bold text-text mb-2">Deadline has passed</h2>
            <p className="text-text-muted text-sm">
              This event is no longer accepting payments. Contact the host for help.
            </p>
          </div>
        ) : isSoldOut ? (
          <div className="card p-8 text-center">
            <div className="text-4xl mb-4">🎊</div>
            <h2 className="font-display text-xl font-bold text-text mb-2">All slots taken!</h2>
            <p className="text-text-muted text-sm">
              This event is fully booked. Contact the host to join a waitlist.
            </p>
          </div>
        ) : (
          <EventCheckoutForm
            eventId={event.id}
            sizeOptions={event.size_options ?? []}
            deliveryEnabled={event.delivery_fee !== null}
            priceKobo={event.price_per_unit}
            deliveryFeeKobo={event.delivery_fee ?? 0}
          />
        )}

        {/* Trust footer */}
        <div className="flex items-center justify-center gap-4 py-4 text-xs text-text-muted flex-wrap">
          <span>🔒 Secured by Paystack</span>
          <span>·</span>
          <span>💳 Card, Transfer, USSD</span>
          <span>·</span>
          <span>📱 SMS receipt</span>
        </div>
      </div>
    </div>
  );
}
