import { notFound } from "next/navigation";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase-server";
import { formatNaira, formatDateTime } from "@/utils/formatters";
import type { Metadata } from "next";
import PrintButton from "./PrintButton";

export const metadata: Metadata = { title: "Order Receipt" };

async function getOrder(id: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("orders")
    .select("id, guest_name, guest_phone, size, delivery_type, delivery_address, amount_paid, status, paystack_reference, created_at, event_id")
    .eq("id", id)
    .in("status", ["paid", "confirmed", "dispatched", "delivered"])
    .single();
  if (!data) return null;

  const { data: event } = await admin
    .from("events").select("title, pickup_address, deadline, price_per_unit, delivery_fee")
    .eq("id", data.event_id).single();

  return { ...data, event: event ?? null };
}

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await getOrder(id);
  if (!order) notFound();

  const shortId = order.id.slice(0, 8).toUpperCase();

  return (
    <div className="min-h-screen bg-surface print:bg-white">
      {/* Print controls — hidden when printing */}
      <div className="print:hidden bg-white border-b border-border">
        <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between">
          <Link href={`/order/${id}`} className="text-sm text-text-muted hover:text-text">← Back</Link>
          <PrintButton />
        </div>
      </div>

      {/* Receipt — this is what prints */}
      <div className="max-w-lg mx-auto px-4 py-8 print:py-4 print:px-6">
        <div className="bg-white rounded-2xl border border-border p-8 print:border-none print:shadow-none print:rounded-none">
          {/* Header */}
          <div className="text-center border-b border-border pb-6 mb-6">
            <div className="flex justify-center mb-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.svg" alt="AsoLink" style={{ height: 32 }} />
            </div>
            <div className="text-xs text-text-muted">Official Payment Receipt</div>
          </div>

          {/* Status badge */}
          <div className="text-center mb-6">
            <span className="inline-flex items-center gap-2 bg-green-50 text-green-700 font-semibold px-4 py-2 rounded-full text-sm">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              Payment Confirmed
            </span>
          </div>

          {/* Order details */}
          <table className="w-full text-sm mb-6">
            <tbody className="divide-y divide-border">
              {[
                { label: "Receipt No.", value: `#${shortId}` },
                { label: "Date", value: formatDateTime(order.created_at) },
                { label: "Guest Name", value: order.guest_name },
                { label: "Phone", value: `*******${order.guest_phone.slice(-4)}` },
                { label: "Event", value: order.event?.title ?? "—" },
                { label: "Size", value: order.size },
                { label: "Collection", value: order.delivery_type === "delivery" ? `Delivery to ${order.delivery_address}` : `Pickup at ${order.event?.pickup_address ?? "—"}` },
                { label: "Paystack Ref.", value: order.paystack_reference, mono: true },
              ].map(({ label, value, mono }) => (
                <tr key={label}>
                  <td className="py-2.5 text-text-muted pr-4 w-36">{label}</td>
                  <td className={`py-2.5 font-medium text-text ${mono ? "font-mono text-xs" : ""}`}>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Amount */}
          <div className="bg-brand-green/5 rounded-xl p-4 flex items-center justify-between">
            <span className="font-semibold text-text">Amount Paid</span>
            <span className="font-display text-2xl font-bold text-brand-green">{formatNaira(order.amount_paid)}</span>
          </div>

          {/* Footer */}
          <div className="text-center text-xs text-text-muted mt-6 pt-6 border-t border-border space-y-1">
            <p>Thank you for your payment!</p>
            <p>Questions? Contact your event host or email hello@asolink.ng</p>
            <p className="font-medium">asolink.vercel.app</p>
          </div>
        </div>
      </div>
    </div>
  );
}
