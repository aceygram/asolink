import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { formatNaira, formatDate, formatOrderStatus } from "@/utils/formatters";
import { ArrowLeft, ExternalLink, Users, Package, TrendingUp, Truck } from "lucide-react";
import type { Metadata } from "next";
import CopyLinkButton from "./CopyLinkButton";

export const metadata: Metadata = { title: "Event Details" };

async function getEventDetails(eventId: string, userId: string) {
  const admin = createAdminClient();

  const { data: event } = await admin
    .from("events")
    .select("*")
    .eq("id", eventId)
    .eq("host_id", userId)
    .single();

  if (!event) return null;

  const { data: orders } = await admin
    .from("orders")
    .select("*")
    .eq("event_id", eventId)
    .order("created_at", { ascending: false });

  return { event, orders: orders ?? [] };
}

export default async function EventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createServerComponentClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const result = await getEventDetails(id, user.id);
  if (!result) notFound();

  const { event, orders } = result;

  type OrderItem = { id: string; status: string; amount_paid: number; delivery_type: string; size: string; guest_name: string; guest_phone: string; created_at: string };
  const typedOrders = orders as OrderItem[];
  const paidOrders = typedOrders.filter((o) => ["paid", "confirmed", "delivered"].includes(o.status));
  const totalCollected = paidOrders.reduce((sum: number, o: OrderItem) => sum + o.amount_paid, 0);
  const deliveryCount = typedOrders.filter((o: OrderItem) => o.delivery_type === "delivery" && paidOrders.find((p: OrderItem) => p.id === o.id)).length;

  // Size breakdown
  const sizeCounts: Record<string, number> = {};
  paidOrders.forEach((o: OrderItem) => {
    sizeCounts[o.size] = (sizeCounts[o.size] || 0) + 1;
  });

  const shareUrl = `${process.env.NEXT_PUBLIC_APP_URL}/e/${event.slug}`;

  return (
    <div className="min-h-screen bg-surface">
      <nav className="sticky top-0 z-40 bg-white border-b border-border">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center gap-4">
          <Link href="/dashboard" className="text-text-muted hover:text-text transition-colors">
            <ArrowLeft size={20} />
          </Link>
          <div className="flex-1 min-w-0">
            <h1 className="font-semibold text-text truncate">{event.title}</h1>
          </div>
          <span className={`text-xs px-2 py-1 rounded-full font-medium shrink-0 ${
            event.status === "active" ? "bg-green-50 text-green-700" : "bg-gray-100 text-gray-600"
          }`}>
            {event.status}
          </span>
        </div>
      </nav>

      <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
        {/* Share link card */}
        <div className="card p-5">
          <div className="text-sm font-medium text-text-muted mb-2">Share link</div>
          <div className="flex items-center gap-3">
            <div className="flex-1 bg-surface-2 rounded-xl px-4 py-3 font-mono text-sm text-text-muted truncate">
              {shareUrl}
            </div>
            <CopyLinkButton url={shareUrl} />
            <Link
              href={`/e/${event.slug}`}
              target="_blank"
              className="flex items-center gap-1.5 text-sm text-brand-green hover:underline shrink-0"
            >
              <ExternalLink size={14} /> Preview
            </Link>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { icon: TrendingUp, label: "Collected", value: formatNaira(totalCollected), color: "text-green-600 bg-green-50" },
            { icon: Users, label: "Paid orders", value: String(paidOrders.length), color: "text-blue-600 bg-blue-50" },
            { icon: Package, label: "Total orders", value: String(orders.length), color: "text-purple-600 bg-purple-50" },
            { icon: Truck, label: "Deliveries", value: String(deliveryCount), color: "text-amber-600 bg-amber-50" },
          ].map(({ icon: Icon, label, value, color }) => (
            <div key={label} className="card p-4">
              <div className={`w-9 h-9 rounded-xl ${color} flex items-center justify-center mb-3`}>
                <Icon size={16} />
              </div>
              <div className="text-xl font-bold text-text">{value}</div>
              <div className="text-xs text-text-muted mt-0.5">{label}</div>
            </div>
          ))}
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          {/* Size breakdown */}
          <div className="card p-5">
            <h3 className="font-semibold text-text mb-4">Size breakdown</h3>
            {Object.keys(sizeCounts).length === 0 ? (
              <p className="text-sm text-text-muted">No paid orders yet</p>
            ) : (
              <div className="space-y-3">
                {Object.entries(sizeCounts)
                  .sort((a, b) => b[1] - a[1])
                  .map(([size, count]) => (
                    <div key={size} className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-surface-2 rounded-lg flex items-center justify-center text-xs font-bold text-text">
                        {size.slice(0, 3)}
                      </div>
                      <div className="flex-1">
                        <div className="flex justify-between text-sm mb-1">
                          <span className="font-medium text-text">{size}</span>
                          <span className="text-text-muted">{count}</span>
                        </div>
                        <div className="h-1.5 bg-surface-2 rounded-full">
                          <div
                            className="h-1.5 bg-brand-green rounded-full"
                            style={{ width: `${(count / paidOrders.length) * 100}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Event info */}
          <div className="card p-5 lg:col-span-2">
            <h3 className="font-semibold text-text mb-4">Event details</h3>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-text-muted">Price per unit</dt>
                <dd className="font-semibold text-text mt-0.5">{formatNaira(event.price_per_unit)}</dd>
              </div>
              <div>
                <dt className="text-text-muted">Deadline</dt>
                <dd className="font-semibold text-text mt-0.5">{formatDate(event.deadline)}</dd>
              </div>
              <div>
                <dt className="text-text-muted">Pickup address</dt>
                <dd className="font-semibold text-text mt-0.5 truncate">{event.pickup_address}</dd>
              </div>
              <div>
                <dt className="text-text-muted">Delivery fee</dt>
                <dd className="font-semibold text-text mt-0.5">
                  {event.delivery_fee !== null ? formatNaira(event.delivery_fee) : "Not available"}
                </dd>
              </div>
              <div>
                <dt className="text-text-muted">Sizes offered</dt>
                <dd className="font-semibold text-text mt-0.5">{event.size_options?.join(", ")}</dd>
              </div>
              <div>
                <dt className="text-text-muted">Total slots</dt>
                <dd className="font-semibold text-text mt-0.5">{event.total_slots ?? "Unlimited"}</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Orders table */}
        <div className="card overflow-hidden">
          <div className="px-6 py-4 border-b border-border">
            <h2 className="font-semibold text-text">Orders ({orders.length})</h2>
          </div>
          {orders.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-text-muted">No orders yet. Share your link!</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-2">
                  <tr>
                    {["Guest", "Size", "Delivery", "Amount", "Status", "Date"].map((h) => (
                      <th key={h} className="text-left px-4 py-3 text-xs font-medium text-text-muted">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {typedOrders.map((order: OrderItem) => {
                    const { label, color } = formatOrderStatus(order.status);
                    return (
                      <tr key={order.id} className="hover:bg-surface-2/50">
                        <td className="px-4 py-3">
                          <div className="font-medium text-text">{order.guest_name}</div>
                          <div className="text-xs text-text-muted">{order.guest_phone}</div>
                        </td>
                        <td className="px-4 py-3 text-text-muted">{order.size}</td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-1 rounded-full ${
                            order.delivery_type === "delivery"
                              ? "bg-blue-50 text-blue-700"
                              : "bg-gray-100 text-gray-600"
                          }`}>
                            {order.delivery_type}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-text">{formatNaira(order.amount_paid)}</td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-1 rounded-full font-medium ${color}`}>{label}</span>
                        </td>
                        <td className="px-4 py-3 text-text-muted">{formatDate(order.created_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
