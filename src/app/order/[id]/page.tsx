import { notFound } from "next/navigation";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase-server";
import { formatNaira, formatDateTime } from "@/utils/formatters";

import ConfirmReceiptButton from "./ConfirmReceiptButton";
import DisputeButton from "./DisputeButton";
import { CheckCircle, Package, Truck, MapPin, Clock } from "lucide-react";

// Page title set via generateMetadata pattern
export const metadata = { title: "Track Your Order" };

async function getOrder(id: string) {
  const admin = createAdminClient();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;

  const { data } = await admin
    .from("orders")
    .select("id, guest_name, size, delivery_type, delivery_address, amount_paid, status, received_at, created_at, event_id")
    .eq("id", id)
    .single();

  if (!data) return null;

  // Fetch event + host separately to avoid join issues
  const { data: event } = await admin
    .from("events")
    .select("title, slug, pickup_address, deadline")
    .eq("id", data.event_id)
    .single();

  return { ...data, event: event ?? null };
}

function TimelineStep({ icon: Icon, label, time, active, done }: {
  icon: React.ElementType; label: string; time?: string; active: boolean; done: boolean;
}) {
  return (
    <div className="flex gap-3">
      <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
        done ? "bg-brand-green text-white" :
        active ? "bg-brand-green/20 text-brand-green ring-2 ring-brand-green/30" :
        "bg-surface-2 text-text-muted"
      }`}>
        {done ? <CheckCircle size={16} /> : <Icon size={16} />}
      </div>
      <div className="flex-1 pb-5 border-l-2 border-dashed border-border ml-[-1.375rem] pl-8 last:border-l-0 last:pb-0">
        <div className={`font-medium text-sm ${active || done ? "text-text" : "text-text-muted"}`}>{label}</div>
        {time && <div className="text-xs text-text-muted mt-0.5">{time}</div>}
      </div>
    </div>
  );
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await getOrder(id);
  if (!order) notFound();

  const isPaid = ["paid", "confirmed", "delivered"].includes(order.status);
  const isDelivered = order.status === "delivered";
  const isDisputed = order.status === "disputed";
  const canConfirm = order.status === "paid";
  // Guest can raise dispute if paid but not yet delivered, within context
  const canDispute = ["paid", "confirmed"].includes(order.status);

  return (
    <div className="min-h-screen bg-surface">
      <div className="bg-white border-b border-border">
        <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between">
          <Link href="/" className="font-display text-lg font-bold text-brand-green">
            Aso<span className="text-brand-gold">Link</span>
          </Link>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 py-6 space-y-4">
        {/* Status banner */}
        <div className={`rounded-2xl p-4 ${
          isDisputed ? "bg-red-50 border border-red-200" :
          isPaid ? "bg-green-50 border border-green-200" :
          "bg-amber-50 border border-amber-200"
        }`}>
          <div className="flex items-center gap-3">
            <div className={`w-9 h-9 rounded-full flex items-center justify-center ${
              isDisputed ? "bg-red-100" : isPaid ? "bg-green-100" : "bg-amber-100"
            }`}>
              {isPaid && !isDisputed ? <CheckCircle size={18} className="text-green-600" /> : <Clock size={18} className={isDisputed ? "text-red-500" : "text-amber-600"} />}
            </div>
            <div>
              <div className={`font-semibold text-sm ${isDisputed ? "text-red-800" : isPaid ? "text-green-800" : "text-amber-800"}`}>
                {isDisputed ? "Dispute raised — under review" : isDelivered ? "Fabric received ✓" : isPaid ? "Payment confirmed" : "Awaiting payment"}
              </div>
              <div className="text-xs mt-0.5 opacity-70">Order #{order.id.slice(0, 8).toUpperCase()}</div>
            </div>
          </div>
        </div>

        {/* Receipt link — visible when paid */}
        {isPaid && (
          <div className="flex justify-end">
            <a href={`/order/${order.id}/receipt`}
              className="flex items-center gap-1.5 text-sm text-brand-green hover:underline">
              🧾 View printable receipt
            </a>
          </div>
        )}

        {/* Order details */}
        <div className="card p-5 space-y-4">
          <h1 className="font-display text-xl font-bold text-text">{order.event?.title}</h1>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-text-muted text-xs">Guest</dt>
              <dd className="font-semibold text-text mt-0.5">{order.guest_name}</dd>
            </div>
            <div>
              <dt className="text-text-muted text-xs">Size</dt>
              <dd className="font-semibold text-text mt-0.5">{order.size}</dd>
            </div>
            <div>
              <dt className="text-text-muted text-xs">Amount paid</dt>
              <dd className="font-semibold text-brand-green mt-0.5">{formatNaira(order.amount_paid)}</dd>
            </div>
            <div>
              <dt className="text-text-muted text-xs">Collection</dt>
              <dd className="font-semibold text-text mt-0.5 capitalize">{order.delivery_type}</dd>
            </div>
          </dl>

          <div className="bg-surface-2 rounded-xl p-3 flex items-start gap-2 text-sm">
            <MapPin size={13} className="mt-0.5 shrink-0 text-brand-green" />
            <div>
              <div className="font-medium text-text text-xs mb-0.5">
                {order.delivery_type === "pickup" ? "Pickup address" : "Delivery to"}
              </div>
              <div className="text-text-muted">
                {order.delivery_type === "pickup" ? order.event?.pickup_address : order.delivery_address}
              </div>
            </div>
          </div>
        </div>

        {/* Timeline */}
        <div className="card p-5">
          <h2 className="font-semibold text-text mb-4">Order status</h2>
          <TimelineStep icon={CheckCircle} label="Payment confirmed"
            time={isPaid ? formatDateTime(order.created_at) : undefined}
            done={isPaid} active={!isPaid} />
          <TimelineStep icon={Package} label="Fabric being prepared"
            done={["confirmed", "delivered"].includes(order.status)}
            active={order.status === "paid"} />
          <TimelineStep icon={order.delivery_type === "delivery" ? Truck : MapPin}
            label={order.delivery_type === "delivery" ? "Out for delivery" : "Ready for pickup"}
            done={isDelivered} active={order.status === "confirmed"} />
          <TimelineStep icon={CheckCircle} label="Fabric received"
            time={isDelivered && order.received_at ? formatDateTime(order.received_at) : undefined}
            done={isDelivered} active={order.status === "confirmed"} />
        </div>

        {/* Confirm receipt */}
        {canConfirm && (
          <div className="card p-5 border-brand-green/30 bg-brand-green/5">
            <div className="font-semibold text-text mb-1">Received your fabric?</div>
            <p className="text-sm text-text-muted mb-4">
              Tap below once you&apos;ve collected your Aso-Ebi. This releases payment to the host.
            </p>
            <ConfirmReceiptButton orderId={order.id} />
          </div>
        )}

        {/* Dispute button */}
        {canDispute && !isDisputed && (
          <div className="card p-5 border-red-100">
            <div className="font-semibold text-text mb-1 text-sm">Problem with your order?</div>
            <p className="text-xs text-text-muted mb-3">
              If you haven&apos;t received your fabric and the deadline has passed, you can raise a dispute. Our team will review within 48 hours.
            </p>
            <DisputeButton orderId={order.id} />
          </div>
        )}

        {isDisputed && (
          <div className="card p-5 bg-red-50 border-red-200">
            <div className="font-semibold text-red-800 text-sm mb-1">Dispute under review</div>
            <p className="text-xs text-red-700">
              Our team is reviewing your case. We&apos;ll resolve it within 48 hours. Contact us at hello@asolink.ng if urgent.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
