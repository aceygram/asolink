"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import Logo from "@/components/Logo";
import { CheckCircle, Package, Truck, MapPin, Clock, AlertTriangle, FileText, ShieldCheck } from "lucide-react";
import { formatNaira } from "@/utils/formatters";
import { createClient } from "@/lib/supabase";
import ConfirmReceiptButton from "./ConfirmReceiptButton";
import DisputeButton from "./DisputeButton";

// Use client so we can poll for real-time status
export const dynamic = "force-dynamic";

type OrderData = {
  id: string; guest_name: string; size: string; delivery_type: string;
  delivery_address: string | null; amount_paid: number; status: string;
  received_at: string | null; created_at: string;
  event_title: string; pickup_address: string;
};

const STEPS = [
  { key: "paid",       label: "Payment confirmed",       statuses: ["paid","confirmed","dispatched","delivered"] },
  { key: "confirmed",  label: "Fabric being prepared",   statuses: ["confirmed","dispatched","delivered"] },
  { key: "dispatched", label: "Fabric sent / en route",  statuses: ["dispatched","delivered"] },
  { key: "delivered",  label: "Fabric received",         statuses: ["delivered"] },
];

function TimelineStep({ label, done, active, last }: {
  label: string; done: boolean; active: boolean; last: boolean;
}) {
  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all ${
          done ? "bg-brand-green text-white" :
          active ? "bg-brand-green/20 text-brand-green ring-2 ring-brand-green/30" :
          "bg-surface-2 text-text-muted"
        }`}>
          {done ? <CheckCircle size={15} /> : <Package size={15} />}
        </div>
        {!last && <div className={`w-0.5 flex-1 min-h-[24px] mt-1 ${done ? "bg-brand-green" : "bg-border"}`} />}
      </div>
      <div className="pb-5 pt-1">
        <span className={`text-sm leading-tight ${done || active ? "font-medium text-text" : "text-text-muted"}`}>
          {label}
        </span>
      </div>
    </div>
  );
}

export default function OrderPage() {
  const params = useParams();
  const id = params.id as string;
  const [order, setOrder] = useState<OrderData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    supabase
      .from("orders")
      .select("id, guest_name, size, delivery_type, delivery_address, amount_paid, status, received_at, created_at, event_id")
      .eq("id", id)
      .single()
      .then(async ({ data, error }) => {
        if (error || !data) { setLoading(false); return; }
        const { data: event } = await supabase
          .from("events").select("title, pickup_address").eq("id", data.event_id).single();
        setOrder({
          ...data,
          event_title: event?.title ?? "—",
          pickup_address: event?.pickup_address ?? "—",
        });
        setLoading(false);
      });
  }, [id]);

  if (loading) return (
    <div className="min-h-screen bg-surface flex items-center justify-center">
      <span className="w-8 h-8 border-2 border-brand-green/30 border-t-brand-green rounded-full animate-spin" />
    </div>
  );

  if (!order) return (
    <div className="min-h-screen bg-surface flex items-center justify-center px-4 text-center">
      <div>
        <div className="hidden">placeholder</div>
        <h2 className="font-display text-xl font-bold text-text mb-2">Order not found</h2>
        <p className="text-text-muted text-sm">This order may not exist or payment wasn&apos;t completed.</p>
      </div>
    </div>
  );

  const isPaid = ["paid","confirmed","dispatched","delivered"].includes(order.status);
  const isDelivered = order.status === "delivered";
  const isDisputed = order.status === "disputed";
  const isRefunded = order.status === "refunded";
  const canConfirm = order.status === "dispatched"; // Only after host marks dispatched
  const canDispute = ["paid","confirmed","dispatched"].includes(order.status);

  return (
    <div className="min-h-screen bg-surface">
      <div className="bg-white border-b border-border">
        <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between">
          <Logo href="/" size="sm" />
          {isPaid && (
            <Link href={`/order/${id}/receipt`}
              className="text-sm text-brand-green hover:underline flex items-center gap-1.5">
              <FileText size={14} /> Receipt
            </Link>
          )}
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 py-5 space-y-4">
        {/* Status banner */}
        <div className={`rounded-2xl p-4 ${
          isRefunded ? "bg-gray-100 border border-gray-200" :
          isDisputed ? "bg-red-50 border border-red-200" :
          isDelivered ? "bg-green-50 border border-green-200" :
          isPaid ? "bg-blue-50 border border-blue-200" :
          "bg-amber-50 border border-amber-200"
        }`}>
          <div className="flex items-center gap-3">
            <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
              isRefunded ? "bg-gray-200" :
              isDisputed ? "bg-red-100" :
              isDelivered ? "bg-green-100" :
              isPaid ? "bg-blue-100" : "bg-amber-100"
            }`}>
              {isDelivered ? <CheckCircle size={18} className="text-green-600" /> :
               isDisputed ? <AlertTriangle size={18} className="text-red-500" /> :
               isPaid ? <Clock size={18} className="text-blue-500" /> :
               <Clock size={18} className="text-amber-500" />}
            </div>
            <div className="min-w-0">
              <div className={`font-semibold text-sm ${
                isRefunded ? "text-gray-700" :
                isDisputed ? "text-red-800" :
                isDelivered ? "text-green-800" :
                isPaid ? "text-blue-800" : "text-amber-800"
              }`}>
                {isRefunded ? "Refund processed" :
                 isDisputed ? "Dispute under review" :
                 isDelivered ? "Fabric received" :
                 order.status === "dispatched" ? "Fabric sent — awaiting your confirmation" :
                 order.status === "confirmed" ? "Fabric being prepared" :
                 isPaid ? "Payment confirmed" : "Awaiting payment"}
              </div>
              <div className="text-xs opacity-60 mt-0.5 font-mono">#{id.slice(0,8).toUpperCase()}</div>
            </div>
          </div>
        </div>

        {/* Order summary */}
        <div className="card p-5 space-y-3">
          <h2 className="font-semibold text-text">{order.event_title}</h2>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
            {[
              { label: "Guest", value: order.guest_name },
              { label: "Size", value: order.size },
              { label: "Amount paid", value: formatNaira(order.amount_paid) },
              { label: "Collection", value: order.delivery_type },
            ].map(({ label, value }) => (
              <div key={label}>
                <div className="text-text-muted text-xs mb-0.5">{label}</div>
                <div className="font-semibold text-text">{value}</div>
              </div>
            ))}
          </div>

          {/* Address */}
          <div className="bg-surface-2 rounded-xl p-3 flex items-start gap-2 text-sm mt-1">
            {order.delivery_type === "delivery"
              ? <Truck size={13} className="mt-0.5 shrink-0 text-brand-green" />
              : <MapPin size={13} className="mt-0.5 shrink-0 text-brand-green" />}
            <div>
              <div className="text-xs font-medium text-text mb-0.5">
                {order.delivery_type === "delivery" ? "Deliver to" : "Pickup address"}
              </div>
              <div className="text-text-muted leading-snug">
                {order.delivery_type === "delivery" ? order.delivery_address : order.pickup_address}
              </div>
            </div>
          </div>
        </div>

        {/* Timeline — vertically spaced for mobile */}
        {!isRefunded && (
          <div className="card p-5">
            <h3 className="font-semibold text-text mb-4">Order status</h3>
            <div>
              {STEPS.map((step, i) => (
                <TimelineStep
                  key={step.key}
                  label={step.label}
                  done={step.statuses.some(s => s === order.status)}
                  active={step.key === order.status || (step.key === "confirmed" && order.status === "paid")}
                  last={i === STEPS.length - 1}
                />
              ))}
            </div>
          </div>
        )}

        {/* Confirm receipt */}
        {canConfirm && (
          <div className="card p-5 bg-brand-green/5 border-brand-green/20">
            <div className="font-semibold text-text mb-1">Got your fabric?</div>
            <p className="text-sm text-text-muted mb-4">
              Tap below once you&apos;ve received your Aso-Ebi. This releases the payment to the host.
            </p>
            <ConfirmReceiptButton orderId={id} />
          </div>
        )}

        {/* Dispute */}
        {canDispute && !isDisputed && (
          <div className="card p-5 border-red-100">
            <div className="font-semibold text-text text-sm mb-1">Problem with your order?</div>
            <p className="text-xs text-text-muted mb-3">
              Haven&apos;t received your fabric after the deadline? Raise a dispute and we&apos;ll review within 48 hours.
            </p>
            <DisputeButton orderId={id} />
          </div>
        )}

        {isDisputed && (
          <div className="card p-4 bg-red-50 border border-red-200">
            <div className="font-semibold text-red-800 text-sm mb-1"></div>
            <p className="text-xs text-red-700">
              Our team is reviewing your case. Resolution within 48 hours. Questions? Email hello@asolink.ng
            </p>
          </div>
        )}

        {isRefunded && (
          <div className="card p-4 bg-green-50 border border-green-200">
            <div className="flex items-center gap-2 font-semibold text-green-800 text-sm mb-1"><ShieldCheck size={14} className="shrink-0" /> Refund processed</div>
            <p className="text-xs text-green-700">A refund has been initiated to your original payment method. Allow 3–5 business days.</p>
          </div>
        )}
      </div>
    </div>
  );
}
