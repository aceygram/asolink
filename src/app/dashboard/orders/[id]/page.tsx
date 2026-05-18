"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useRouter } from "next/navigation";
import { ArrowLeft, Truck, CheckCircle, Phone, MapPin, Package } from "lucide-react";
import toast from "react-hot-toast";
import { createClient } from "@/lib/supabase";
import { formatNaira, formatDateTime, formatOrderStatus } from "@/utils/formatters";

type OrderDetail = {
  id: string; guest_name: string; guest_phone: string; guest_whatsapp: string;
  size: string; delivery_type: string; delivery_address: string | null;
  amount_paid: number; status: string; paystack_reference: string;
  received_at: string | null; created_at: string;
  event_title?: string; event_pickup?: string;
};

export default function HostOrderViewPage() {
  const params = useParams();
  const id = params.id as string;
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [dispatching, setDispatching] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    supabase
      .from("orders")
      .select("*, events(title, pickup_address)")
      .eq("id", id)
      .single()
      .then(({ data, error }) => {
        if (error || !data) { toast.error("Order not found"); router.push("/dashboard"); return; }
        const events = Array.isArray(data.events) ? data.events[0] : data.events;
        setOrder({ ...data, event_title: events?.title, event_pickup: events?.pickup_address });
        setLoading(false);
      });
  }, [id, router]);

  const handleDispatch = async () => {
    if (!confirm("Mark this order as dispatched? This tells the guest their fabric has been sent.")) return;
    setDispatching(true);
    try {
      const res = await fetch("/api/mark-dispatched", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: id }),
      });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error || "Failed"); return; }
      toast.success("Order marked as dispatched! Guest has been notified.");
      setOrder((prev) => prev ? { ...prev, status: "dispatched" } : prev);
    } catch { toast.error("Something went wrong"); }
    finally { setDispatching(false); }
  };

  if (loading) return (
    <div className="min-h-screen bg-surface flex items-center justify-center">
      <span className="w-8 h-8 border-2 border-brand-green/30 border-t-brand-green rounded-full animate-spin" />
    </div>
  );

  if (!order) return null;

  const { label, color } = formatOrderStatus(order.status);
  const canDispatch = ["paid", "confirmed"].includes(order.status);

  return (
    <div className="min-h-screen bg-surface">
      <nav className="sticky top-0 z-40 bg-white border-b border-border">
        <div className="max-w-lg mx-auto px-4 h-14 flex items-center gap-3">
          <button onClick={() => router.back()} className="text-text-muted hover:text-text">
            <ArrowLeft size={20} />
          </button>
          <h1 className="font-semibold text-text flex-1">Order Detail</h1>
          <span className={`text-xs px-2 py-1 rounded-full font-medium ${color}`}>{label}</span>
        </div>
      </nav>

      <div className="max-w-lg mx-auto px-4 py-6 space-y-4">
        {/* Guest info */}
        <div className="card p-5 space-y-3">
          <h2 className="font-semibold text-text">Guest</h2>
          <div className="flex items-start justify-between">
            <div>
              <div className="font-medium text-text">{order.guest_name}</div>
              <div className="text-sm text-text-muted mt-0.5">{order.guest_phone}</div>
            </div>
            <div className="flex gap-2">
              <a href={`tel:${order.guest_phone}`}
                className="w-9 h-9 bg-brand-green/10 rounded-xl flex items-center justify-center text-brand-green hover:bg-brand-green/20">
                <Phone size={15} />
              </a>
              <a href={`https://wa.me/${order.guest_phone.replace(/^0/, "234")}`}
                target="_blank" rel="noopener noreferrer"
                className="w-9 h-9 bg-[#25D366]/10 rounded-xl flex items-center justify-center hover:bg-[#25D366]/20">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="#25D366">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                </svg>
              </a>
            </div>
          </div>
        </div>

        {/* Order details */}
        <div className="card p-5 space-y-3">
          <h2 className="font-semibold text-text">Order Details</h2>
          <dl className="space-y-2 text-sm">
            {[
              { label: "Event", value: order.event_title ?? "—" },
              { label: "Size", value: order.size },
              { label: "Amount paid", value: formatNaira(order.amount_paid) },
              { label: "Collection", value: order.delivery_type },
              { label: "Reference", value: order.paystack_reference },
              { label: "Order placed", value: formatDateTime(order.created_at) },
              ...(order.received_at ? [{ label: "Received", value: formatDateTime(order.received_at) }] : []),
            ].map(({ label, value }) => (
              <div key={label} className="flex justify-between">
                <dt className="text-text-muted">{label}</dt>
                <dd className="font-medium text-text text-right max-w-[200px] truncate">{value}</dd>
              </div>
            ))}
          </dl>

          {order.delivery_type === "delivery" && order.delivery_address && (
            <div className="bg-surface-2 rounded-xl p-3 flex items-start gap-2 text-sm">
              <Truck size={13} className="text-brand-green mt-0.5 shrink-0" />
              <div>
                <div className="text-xs font-medium text-text mb-0.5">Deliver to</div>
                <div className="text-text-muted">{order.delivery_address}</div>
              </div>
            </div>
          )}
          {order.delivery_type === "pickup" && order.event_pickup && (
            <div className="bg-surface-2 rounded-xl p-3 flex items-start gap-2 text-sm">
              <MapPin size={13} className="text-brand-green mt-0.5 shrink-0" />
              <div>
                <div className="text-xs font-medium text-text mb-0.5">Pickup address</div>
                <div className="text-text-muted">{order.event_pickup}</div>
              </div>
            </div>
          )}
        </div>

        {/* Status timeline */}
        <div className="card p-5">
          <h2 className="font-semibold text-text mb-4">Status Timeline</h2>
          <div className="space-y-3">
            {[
              { key: "paid", label: "Payment confirmed", done: ["paid","confirmed","dispatched","delivered"].includes(order.status) },
              { key: "confirmed", label: "Fabric being prepared", done: ["confirmed","dispatched","delivered"].includes(order.status) },
              { key: "dispatched", label: "Fabric sent out", done: ["dispatched","delivered"].includes(order.status), active: order.status === "confirmed" || order.status === "paid" },
              { key: "delivered", label: "Guest confirmed receipt", done: order.status === "delivered" },
            ].map(({ key, label, done, active }) => (
              <div key={key} className="flex items-center gap-3">
                <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                  done ? "bg-brand-green text-white" : active ? "bg-brand-green/20 text-brand-green" : "bg-surface-2 text-text-muted"
                }`}>
                  {done ? <CheckCircle size={14} /> : <Package size={14} />}
                </div>
                <span className={`text-sm ${done ? "font-medium text-text" : "text-text-muted"}`}>{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Mark dispatched */}
        {canDispatch && (
          <div className="card p-5 bg-brand-green/5 border-brand-green/20">
            <div className="font-semibold text-text mb-1">Ready to send fabric?</div>
            <p className="text-sm text-text-muted mb-4">
              Once you&apos;ve sent the fabric to this guest, tap below to update the order status. The guest will be notified via SMS/WhatsApp.
            </p>
            <button onClick={handleDispatch} disabled={dispatching}
              className="btn-primary w-full flex items-center justify-center gap-2">
              {dispatching
                ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                : <Truck size={16} />}
              {dispatching ? "Updating..." : "Mark fabric as sent"}
            </button>
          </div>
        )}

        {order.status === "dispatched" && (
          <div className="card p-4 bg-blue-50 border-blue-200">
            <div className="text-sm font-medium text-blue-800">Fabric marked as sent ✓</div>
            <p className="text-xs text-blue-700 mt-1">Waiting for guest to confirm receipt.</p>
          </div>
        )}
      </div>
    </div>
  );
}
