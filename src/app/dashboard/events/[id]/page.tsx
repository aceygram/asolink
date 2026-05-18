import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { formatNaira, formatDate, formatOrderStatus } from "@/utils/formatters";
import { ArrowLeft, ExternalLink, Users, Package, TrendingUp, Truck, Pencil } from "lucide-react";
import type { Metadata } from "next";
import CopyLinkButton from "./CopyLinkButton";
import EventActions from "./EventActions";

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
    .select("id, guest_name, guest_phone, size, delivery_type, amount_paid, status, created_at")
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

  type OrderItem = {
    id: string; guest_name: string; guest_phone: string; size: string;
    delivery_type: string; amount_paid: number; status: string; created_at: string;
  };
  const typedOrders = orders as OrderItem[];
  const paidOrders = typedOrders.filter((o) =>
    ["paid", "confirmed", "delivered", "dispatched"].includes(o.status)
  );
  const unpaidOrders = typedOrders.filter((o) =>
    ["pending"].includes(o.status)
  );
  const totalCollected = paidOrders.reduce((sum, o) => sum + o.amount_paid, 0);
  const deliveryCount = paidOrders.filter((o) => o.delivery_type === "delivery").length;

  const sizeCounts: Record<string, number> = {};
  paidOrders.forEach((o) => {
    sizeCounts[o.size] = (sizeCounts[o.size] || 0) + 1;
  });

  const shareUrl = `${process.env.NEXT_PUBLIC_APP_URL}/e/${event.slug}`;

  // WhatsApp share URL with pre-filled message
  const whatsappText = encodeURIComponent(
    `Hi! Please pay for your Aso-Ebi for *${event.title}*.\n\n` +
    `💰 Price: ${formatNaira(event.price_per_unit)}\n` +
    `📅 Deadline: ${formatDate(event.deadline)}\n\n` +
    `👉 Pay here: ${shareUrl}`
  );
  const whatsappUrl = `https://wa.me/?text=${whatsappText}`;

  return (
    <div className="min-h-screen bg-surface">
      {/* Nav */}
      <nav className="sticky top-0 z-40 bg-white border-b border-border">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center gap-3">
          <Link href="/dashboard" className="text-text-muted hover:text-text">
            <ArrowLeft size={20} />
          </Link>
          <div className="flex-1 min-w-0">
            <h1 className="font-semibold text-text truncate">{event.title}</h1>
          </div>
          <div className="flex items-center gap-2">
            <span className={`text-xs px-2 py-1 rounded-full font-medium hidden sm:block ${
              event.status === "active" ? "bg-green-50 text-green-700" :
              event.status === "closed" ? "bg-amber-50 text-amber-700" :
              "bg-gray-100 text-gray-600"
            }`}>
              {event.status}
            </span>
            <Link href={`/dashboard/events/${id}/edit`}
              className="flex items-center gap-1.5 text-sm text-text-muted hover:text-text border border-border px-3 py-1.5 rounded-xl hover:bg-surface-2 transition-all">
              <Pencil size={13} /> Edit
            </Link>
          </div>
        </div>
      </nav>

      <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
        {/* Share link card */}
        <div className="card p-4 space-y-3">
          <div className="text-xs font-medium text-text-muted">Share link</div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex-1 bg-surface-2 rounded-xl px-3 py-2.5 font-mono text-sm text-text-muted truncate min-w-0">
              {shareUrl}
            </div>
            <CopyLinkButton url={shareUrl} />
            <Link href={`/e/${event.slug}`} target="_blank"
              className="flex items-center gap-1 text-sm text-brand-green hover:underline shrink-0">
              <ExternalLink size={13} /> View
            </Link>
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-sm bg-[#25D366] text-white px-3 py-2 rounded-xl hover:bg-[#1ebe5d] transition-colors shrink-0">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
              </svg>
              WhatsApp
            </a>
          </div>
        </div>

        {/* Stats grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { icon: TrendingUp, label: "Collected", value: formatNaira(totalCollected), color: "text-green-600 bg-green-50" },
            { icon: Users, label: "Paid orders", value: String(paidOrders.length), color: "text-blue-600 bg-blue-50" },
            { icon: Package, label: "Pending payment", value: String(unpaidOrders.length), color: "text-amber-600 bg-amber-50" },
            { icon: Truck, label: "Deliveries", value: String(deliveryCount), color: "text-purple-600 bg-purple-50" },
          ].map(({ icon: Icon, label, value, color }) => (
            <div key={label} className="card p-4">
              <div className={`w-8 h-8 rounded-xl ${color} flex items-center justify-center mb-3`}>
                <Icon size={15} />
              </div>
              <div className="text-xl font-bold text-text">{value}</div>
              <div className="text-xs text-text-muted mt-0.5">{label}</div>
            </div>
          ))}
        </div>

        <div className="grid lg:grid-cols-3 gap-5">
          {/* Size breakdown */}
          <div className="card p-5">
            <h3 className="font-semibold text-text mb-4 text-sm">Size breakdown</h3>
            {Object.keys(sizeCounts).length === 0 ? (
              <p className="text-sm text-text-muted">No paid orders yet</p>
            ) : (
              <div className="space-y-3">
                {Object.entries(sizeCounts).sort((a, b) => b[1] - a[1]).map(([size, count]) => (
                  <div key={size} className="flex items-center gap-3">
                    <div className="w-8 h-8 bg-surface-2 rounded-lg flex items-center justify-center text-xs font-bold text-text shrink-0">
                      {size.slice(0, 3)}
                    </div>
                    <div className="flex-1">
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium text-text">{size}</span>
                        <span className="text-text-muted">{count}</span>
                      </div>
                      <div className="h-1.5 bg-surface-2 rounded-full">
                        <div className="h-1.5 bg-brand-green rounded-full"
                          style={{ width: `${Math.round((count / paidOrders.length) * 100)}%` }} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Event info */}
          <div className="card p-5 lg:col-span-2">
            <h3 className="font-semibold text-text mb-4 text-sm">Event details</h3>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              {[
                { label: "Price per unit", value: formatNaira(event.price_per_unit) },
                { label: "Deadline", value: formatDate(event.deadline) },
                { label: "Pickup address", value: event.pickup_address },
                { label: "Delivery fee", value: event.delivery_fee !== null ? formatNaira(event.delivery_fee) : "Not available" },
                { label: "Sizes", value: event.size_options?.join(", ") || "—" },
                { label: "Total slots", value: event.total_slots != null ? String(event.total_slots) : "Unlimited" },
              ].map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-text-muted text-xs">{label}</dt>
                  <dd className="font-semibold text-text mt-0.5 truncate">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {/* Orders tabs — paid + unpaid + export */}
        <div className="card overflow-hidden">
          <div className="px-5 py-3 border-b border-border flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <h2 className="font-semibold text-text text-sm">
                Paid Orders
                <span className="ml-2 bg-green-50 text-green-700 text-xs px-2 py-0.5 rounded-full font-bold">
                  {paidOrders.length}
                </span>
              </h2>
            </div>
            <EventActions eventId={id} eventStatus={event.status} />
          </div>

          {paidOrders.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-text-muted text-sm">No paid orders yet. Share your link!</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[500px]">
                <thead className="bg-surface-2">
                  <tr>
                    {["Guest", "Size", "Type", "Amount", "Status", "Date"].map((h) => (
                      <th key={h} className="text-left px-4 py-2.5 text-xs font-medium text-text-muted">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paidOrders.map((order) => {
                    const { label, color } = formatOrderStatus(order.status);
                    return (
                      <tr key={order.id} className="hover:bg-surface-2/50 cursor-pointer" onClick={() => window.location.href=`/dashboard/orders/${order.id}`}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-text">{order.guest_name}</div>
                          <div className="text-xs text-text-muted">{order.guest_phone}</div>
                        </td>
                        <td className="px-4 py-3 text-text-muted">{order.size}</td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-0.5 rounded-full ${
                            order.delivery_type === "delivery" ? "bg-blue-50 text-blue-700" : "bg-gray-100 text-gray-600"
                          }`}>{order.delivery_type}</span>
                        </td>
                        <td className="px-4 py-3 font-medium text-text">{formatNaira(order.amount_paid)}</td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${color}`}>{label}</span>
                        </td>
                        <td className="px-4 py-3 text-text-muted whitespace-nowrap">{formatDate(order.created_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Unpaid / pending orders */}
        {unpaidOrders.length > 0 && (
          <div className="card overflow-hidden">
            <div className="px-5 py-3 border-b border-border">
              <h2 className="font-semibold text-text text-sm">
                Awaiting Payment
                <span className="ml-2 bg-amber-50 text-amber-700 text-xs px-2 py-0.5 rounded-full font-bold">
                  {unpaidOrders.length}
                </span>
              </h2>
              <p className="text-xs text-text-muted mt-0.5">
                These guests started checkout but haven&apos;t paid yet.
              </p>
            </div>
            <div className="divide-y divide-border">
              {unpaidOrders.map((order) => (
                <div key={order.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-text text-sm">{order.guest_name}</div>
                    <div className="text-xs text-text-muted">{order.guest_phone} · Size {order.size}</div>
                  </div>
                  <a href={`https://wa.me/${order.guest_phone.replace(/^0/, "234")}?text=${encodeURIComponent(
                    `Hi ${order.guest_name.split(" ")[0]}! Just a reminder — your Aso-Ebi for *${event.title}* is waiting. Complete your payment here: ${shareUrl}`
                  )}`}
                    target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-xs bg-[#25D366] text-white px-3 py-1.5 rounded-lg hover:bg-[#1ebe5d] transition-colors shrink-0">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                    </svg>
                    Remind
                  </a>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
