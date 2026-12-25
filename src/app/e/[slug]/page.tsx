import { notFound } from "next/navigation";
import Link from "next/link";
import Logo from "@/components/Logo";
import { createAdminClient } from "@/lib/supabase-server";
import { formatNaira, formatDeadlineCountdown, formatDate } from "@/utils/formatters";
import type { Metadata } from "next";
import EventCheckoutForm from "./EventCheckoutForm";
import ShareButtons from "./ShareButtons";
import { MapPin, Calendar, Clock, Package, ShieldCheck, CreditCard, MessageSquare } from "lucide-react";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const admin = createAdminClient();
  const { data } = await admin.from("events").select("title, price_per_unit, price_type").eq("slug", slug).eq("status", "active").single();
  if (!data) return { title: "Event Not Found" };
  return {
    title: `${data.title} – Aso-Ebi`,
    description: data.price_type === "flexible"
      ? "Pay for your Aso-Ebi fabric. You choose the amount."
      : `Pay for your Aso-Ebi fabric. ${formatNaira(data.price_per_unit)} per unit.`,
  };
}

async function getEvent(slug: string) {
  const admin = createAdminClient();
  const { data: event, error } = await admin
    .from("events")
    .select("id, title, slug, description, tagline, fabric_image_url, price_per_unit, delivery_fee, deadline, pickup_address, size_options, status, total_slots, host_id, accent_color, price_type")
    .eq("slug", slug)
    .eq("status", "active")
    .single();

  if (error) console.error("[event-page] query error:", error.message, "| slug:", slug);
  if (!event) return null;

  const { data: host } = await admin.from("hosts").select("full_name").eq("id", event.host_id).single();
  const { count: paidCount } = await admin
    .from("orders").select("id", { count: "exact", head: true })
    .eq("event_id", event.id).in("status", ["paid", "confirmed", "delivered"]);

  return { event: { ...event, hostName: host?.full_name ?? "Host" }, paidCount: paidCount ?? 0 };
}

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const result = await getEvent(slug);
  if (!result) notFound();

  const { event, paidCount } = result;
  const countdown = formatDeadlineCountdown(event.deadline);
  // FIX #8: only show slots when total_slots is explicitly set (not null)
  const slotsLeft = event.total_slots !== null ? event.total_slots - paidCount : null;
  const isSoldOut = slotsLeft !== null && slotsLeft <= 0;

  const flexible = event.price_type === "flexible";
  const priceLabel = flexible ? "You choose the amount" : formatNaira(event.price_per_unit);

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const shareUrl = `${appUrl}/e/${event.slug}`;

  return (
    <div className="min-h-screen bg-surface">
      {/* Header */}
      <div className="bg-white border-b border-border">
        <div className="max-w-2xl mx-auto px-4 h-14 flex items-center justify-between">
          <Logo href="/" size="sm" />
          <span className="text-xs text-text-muted">Secured by Paystack</span>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-5 space-y-4">
        {/* Fabric image */}
        {event.fabric_image_url && (
          <div className="rounded-2xl overflow-hidden aspect-[16/9] bg-surface-2 border border-border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={event.fabric_image_url} alt={`${event.title} fabric`} className="w-full h-full object-cover" />
          </div>
        )}

        {/* Event info */}
        <div className="card p-5 space-y-4">
          <div>
            <div className="text-xs font-medium text-text-muted uppercase tracking-wide mb-1">
              Hosted by {event.hostName}
            </div>
            <h1 className="font-display text-2xl md:text-3xl font-bold text-text leading-tight">{event.title}</h1>
            {event.description && <p className="text-text-muted mt-2 text-sm leading-relaxed">{event.description}</p>}
            {(event as { tagline?: string }).tagline && (
              <p className="mt-2 text-sm font-medium italic" style={{ color: (event as { accent_color?: string }).accent_color ?? "#0D6E4B" }}>
                &ldquo;{(event as { tagline?: string }).tagline}&rdquo;
              </p>
            )}
          </div>

          {/* Price */}
          <div className="flex items-end gap-3 flex-wrap">
            <div className="font-display text-4xl font-bold text-brand-green">{priceLabel}</div>
            <div className="text-text-muted text-sm pb-1">{flexible ? `minimum ${formatNaira(event.price_per_unit)}` : "per unit"}</div>
            {event.delivery_fee !== null && (
              <div className="text-sm text-text-muted pb-1">
                + {event.delivery_fee === 0 ? "free delivery" : `${formatNaira(event.delivery_fee)} delivery`}
              </div>
            )}
          </div>

          {/* Status pills */}
          <div className="flex flex-wrap gap-2">
            <div className={`flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-xl font-medium ${
              countdown.isPast ? "bg-gray-100 text-gray-600" :
              countdown.isUrgent ? "bg-amber-50 text-amber-700" : "bg-green-50 text-green-700"
            }`}>
              <Clock size={13} /> {countdown.text}
            </div>
            <div className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-xl bg-surface-2 text-text-muted">
              <Calendar size={13} /> {formatDate(event.deadline)}
            </div>
            {/* FIX #8: only show slots pill when total_slots is not null */}
            {slotsLeft !== null && (
              <div className={`flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-xl font-medium ${
                slotsLeft <= 5 ? "bg-red-50 text-red-700" : "bg-surface-2 text-text-muted"
              }`}>
                <Package size={13} /> {slotsLeft} {slotsLeft === 1 ? "slot" : "slots"} left
              </div>
            )}
          </div>

          {/* Pickup */}
          <div className="flex items-start gap-2 text-sm text-text-muted border-t border-border pt-4">
            <MapPin size={13} className="mt-0.5 shrink-0 text-brand-green" />
            <span><strong className="text-text">Pickup:</strong> {event.pickup_address}</span>
          </div>
        </div>

        {/* Share buttons — always visible */}
        <ShareButtons url={shareUrl} title={event.title} price={priceLabel} />

        {/* Checkout / closed states */}
        {countdown.isPast ? (
          <div className="card p-8 text-center">
            <div className="w-14 h-14 bg-gray-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Clock size={28} className="text-gray-400" />
            </div>
            <h2 className="font-display text-xl font-bold text-text mb-2">Deadline has passed</h2>
            <p className="text-text-muted text-sm">This event is no longer accepting payments.</p>
          </div>
        ) : isSoldOut ? (
          <div className="card p-8 text-center">
            <div className="w-14 h-14 bg-brand-green/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Package size={28} className="text-brand-green" />
            </div>
            <h2 className="font-display text-xl font-bold text-text mb-2">All slots taken</h2>
            <p className="text-text-muted text-sm">Contact the host to join a waitlist.</p>
          </div>
        ) : (
          <EventCheckoutForm
            eventId={event.id}
            sizeOptions={event.size_options ?? []}
            deliveryEnabled={event.delivery_fee !== null}
            priceKobo={event.price_per_unit}
            deliveryFeeKobo={event.delivery_fee ?? 0}
            flexible={flexible}
            accentColor={(event as { accent_color?: string }).accent_color ?? "#0D6E4B"}
          />
        )}

        <div className="flex items-center justify-center gap-3 py-3 text-xs text-text-muted flex-wrap">
          <span className="flex items-center gap-1"><ShieldCheck size={13} className="text-brand-green" /> Secured by Paystack</span>
          <span>·</span>
          <span className="flex items-center gap-1"><CreditCard size={13} /> Card, Transfer, USSD</span>
          <span>·</span>
          <span className="flex items-center gap-1"><MessageSquare size={13} /> SMS receipt</span>
        </div>
        <div className="text-center pb-4">
          <Link href="/find-order" className="text-xs text-text-muted hover:text-brand-green transition-colors">
            Already paid? Lost your order link? →
          </Link>
        </div>
      </div>
    </div>
  );
}
