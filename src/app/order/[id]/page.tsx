import { notFound } from "next/navigation";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase-server";
import { formatNaira, formatDateTime, formatOrderStatus } from "@/utils/formatters";
import type { Metadata } from "next";
import ConfirmReceiptButton from "./ConfirmReceiptButton";
import { CheckCircle, Package, Truck, MapPin, Clock } from "lucide-react";

export const metadata: Metadata = { title: "Track Your Order" };

async function getOrder(id: string) {
  const admin = createAdminClient();

  // Validate UUID format before querying
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return null;
  }

  const { data } = await admin
    .from("orders")
    .select(`
      id, guest_name, size, delivery_type, delivery_address,
      amount_paid, status, received_at, created_at,
      events (title, slug, pickup_address, deadline, hosts (full_name))
    `)
    .eq("id", id)
    .single();

  return data;
}

// ── Timeline step ─────────────────────────────────────────
function TimelineStep({
  icon: Icon,
  label,
  time,
  active,
  done,
}: {
  icon: React.ElementType;
  label: string;
  time?: string;
  active: boolean;
  done: boolean;
}) {
  return (
    <div className="flex items-start gap-4">
      <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
        done ? "bg-brand-green text-white" :
        active ? "bg-brand-green/20 text-brand-green ring-2 ring-brand-green/40" :
        "bg-surface-2 text-text-muted"
      }`}>
        {done ? <CheckCircle size={18} /> : <Icon size={18} />}
      </div>
      <div className="flex-1 pb-6 border-l-2 border-dashed border-border pl-4 -ml-[calc(2.5rem/2+0.25rem)] last:border-l-0">
        <div className={`font-medium text-sm ${active || done ? "text-text" : "text-text-muted"}`}>{label}</div>
        {time && <div className="text-xs text-text-muted mt-0.5">{time}</div>}
      </div>
    </div>
  );
}

export default async function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const order = await getOrder(id);

  if (!order) notFound();

  const { label } = formatOrderStatus(order.status);
  type EventShape = { title: string; slug: string; pickup_address: string; deadline: string; hosts: { full_name: string } | null };
  const rawEvent = order.events;
  const firstEvent = (Array.isArray(rawEvent) ? rawEvent[0] ?? null : rawEvent) as unknown as (EventShape & { hosts: { full_name: string }[] | null }) | null;
  const event: EventShape | null = firstEvent ? {
    ...firstEvent,
    hosts: Array.isArray(firstEvent.hosts) ? (firstEvent.hosts[0] ?? null) : firstEvent.hosts,
  } : null;
  const isPaid = ["paid", "confirmed", "delivered"].includes(order.status);
  const isDelivered = order.status === "delivered";
  const canConfirm = order.status === "paid" && order.delivery_type === "pickup";

  return (
    <div className="min-h-screen bg-surface">
      <div className="bg-white border-b border-border">
        <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between">
          <Link href="/" className="font-display text-lg font-bold text-brand-green">
            Aso<span className="text-brand-gold">Link</span>
          </Link>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 py-8 space-y-5">
        {/* ── Status banner ───────────────────── */}
        <div className={`rounded-2xl p-5 ${isPaid ? "bg-green-50 border border-green-200" : "bg-amber-50 border border-amber-200"}`}>
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center ${isPaid ? "bg-green-100" : "bg-amber-100"}`}>
              {isPaid ? <CheckCircle size={20} className="text-green-600" /> : <Clock size={20} className="text-amber-600" />}
            </div>
            <div>
              <div className={`font-semibold text-sm ${isPaid ? "text-green-800" : "text-amber-800"}`}>{label}</div>
              <div className={`text-xs mt-0.5 ${isPaid ? "text-green-700" : "text-amber-700"}`}>
                Order #{order.id.slice(0, 8).toUpperCase()}
              </div>
            </div>
          </div>
        </div>

        {/* ── Order details ────────────────────── */}
        <div className="card p-6 space-y-4">
          <h1 className="font-display text-xl font-bold text-text">{event?.title}</h1>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-text-muted">Guest</dt>
              <dd className="font-semibold text-text mt-0.5">{order.guest_name}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Size</dt>
              <dd className="font-semibold text-text mt-0.5">{order.size}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Amount paid</dt>
              <dd className="font-semibold text-brand-green mt-0.5">{formatNaira(order.amount_paid)}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Collection</dt>
              <dd className="font-semibold text-text mt-0.5 capitalize">{order.delivery_type}</dd>
            </div>
          </dl>

          {/* Address info */}
          <div className="bg-surface-2 rounded-xl p-3 flex items-start gap-2 text-sm">
            <MapPin size={14} className="mt-0.5 shrink-0 text-brand-green" />
            <div>
              {order.delivery_type === "pickup" ? (
                <>
                  <div className="font-medium text-text text-xs mb-0.5">Pickup address</div>
                  <div className="text-text-muted">{event?.pickup_address}</div>
                </>
              ) : (
                <>
                  <div className="font-medium text-text text-xs mb-0.5">Delivery to</div>
                  <div className="text-text-muted">{order.delivery_address}</div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ── Order timeline ───────────────────── */}
        <div className="card p-6">
          <h2 className="font-semibold text-text mb-5">Order status</h2>
          <div>
            <TimelineStep
              icon={CheckCircle}
              label="Payment confirmed"
              time={isPaid ? formatDateTime(order.created_at) : undefined}
              done={isPaid}
              active={!isPaid}
            />
            <TimelineStep
              icon={Package}
              label="Fabric being prepared"
              done={["confirmed", "delivered"].includes(order.status)}
              active={order.status === "paid"}
            />
            <TimelineStep
              icon={order.delivery_type === "delivery" ? Truck : MapPin}
              label={order.delivery_type === "delivery" ? "Out for delivery" : "Ready for pickup"}
              done={isDelivered}
              active={order.status === "confirmed"}
            />
            <TimelineStep
              icon={CheckCircle}
              label="Fabric received"
              time={isDelivered && order.received_at ? formatDateTime(order.received_at) : undefined}
              done={isDelivered}
              active={order.status === "confirmed"}
            />
          </div>
        </div>

        {/* ── Confirm receipt ──────────────────── */}
        {canConfirm && (
          <div className="card p-6 border-brand-green/30 bg-brand-green/5">
            <div className="flex items-start gap-3 mb-4">
              <CheckCircle size={20} className="text-brand-green mt-0.5 shrink-0" />
              <div>
                <div className="font-semibold text-text">Received your fabric?</div>
                <div className="text-sm text-text-muted mt-1">
                  Tap below when you&apos;ve collected your Aso-Ebi. This releases the payment to the host.
                </div>
              </div>
            </div>
            <ConfirmReceiptButton orderId={order.id} />
          </div>
        )}
      </div>
    </div>
  );
}
