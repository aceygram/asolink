"use client";

import { useState, useMemo } from "react";
import { formatNaira, formatDate, formatOrderStatus } from "@/utils/formatters";
// formatOrderStatus used inside table rows
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Truck, Download } from "lucide-react";

type Order = {
  id: string; guest_name: string; guest_phone: string; size: string;
  delivery_type: string; amount_paid: number; status: string; created_at: string;
};

interface Props {
  orders: Order[];
  eventId: string;
}

const STATUS_TABS = [
  { key: "all",        label: "All" },
  { key: "paid",       label: "Paid" },
  { key: "dispatched", label: "Sent" },
  { key: "delivered",  label: "Received" },
  { key: "pending",    label: "Unpaid" },
  { key: "disputed",   label: "Disputed" },
];

export default function OrderFilters({ orders, eventId }: Props) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [sizeFilter, setSizeFilter] = useState("all");
  const [dispatching, setDispatching] = useState(false);
  const [exporting, setExporting] = useState(false);
  const router = useRouter();

  const sizes = useMemo(() => {
    const set = new Set(orders.map((o) => o.size));
    return ["all", ...Array.from(set)];
  }, [orders]);

  const filtered = useMemo(() => orders.filter((o) => {
    const statusMatch = statusFilter === "all"
      ? true
      : statusFilter === "paid"
      ? ["paid", "confirmed", "dispatched", "delivered"].includes(o.status)
      : o.status === statusFilter;
    const sizeMatch = sizeFilter === "all" || o.size === sizeFilter;
    return statusMatch && sizeMatch;
  }), [orders, statusFilter, sizeFilter]);

  const dispatchableCount = orders.filter((o) => ["paid", "confirmed"].includes(o.status)).length;

  const handleBulkDispatch = async () => {
    if (!confirm(`Mark all ${dispatchableCount} paid orders as dispatched? Guests will be notified via SMS.`)) return;
    setDispatching(true);
    try {
      const res = await fetch("/api/bulk-dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_id: eventId }),
      });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error || "Failed"); return; }
      toast.success(`${data.dispatched} orders marked as sent! Guests notified.`);
      router.refresh();
    } catch { toast.error("Something went wrong"); }
    finally { setDispatching(false); }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await fetch(`/api/export-orders?event_id=${eventId}`);
      if (!res.ok) { toast.error("Export failed"); return; }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const filename = res.headers.get("Content-Disposition")?.match(/filename="(.+)"/)?.[1] ?? "orders.csv";
      a.href = url; a.download = filename; a.click();
      URL.revokeObjectURL(url);
    } catch { toast.error("Export failed"); }
    finally { setExporting(false); }
  };

  return (
    <div className="space-y-4">
      {/* Action bar */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* Size filter */}
        {sizes.length > 2 && (
          <select
            value={sizeFilter}
            onChange={(e) => setSizeFilter(e.target.value)}
            className="text-sm border border-border rounded-xl px-3 py-2 bg-white text-text-muted focus:outline-none focus:border-brand-green"
          >
            {sizes.map((s) => (
              <option key={s} value={s}>{s === "all" ? "All sizes" : s}</option>
            ))}
          </select>
        )}

        <div className="ml-auto flex items-center gap-2">
          {/* Export */}
          <button onClick={handleExport} disabled={exporting}
            className="flex items-center gap-1.5 text-xs border border-border px-3 py-2 rounded-xl hover:bg-surface-2 text-text-muted hover:text-text disabled:opacity-50">
            {exporting
              ? <span className="w-3 h-3 border border-current/30 border-t-current rounded-full animate-spin" />
              : <Download size={13} />}
            Export CSV
          </button>

          {/* Bulk dispatch */}
          {dispatchableCount > 0 && (
            <button onClick={handleBulkDispatch} disabled={dispatching}
              className="flex items-center gap-1.5 text-xs bg-brand-green text-white px-3 py-2 rounded-xl hover:bg-brand-green-light disabled:opacity-50">
              {dispatching
                ? <span className="w-3 h-3 border border-white/30 border-t-white rounded-full animate-spin" />
                : <Truck size={13} />}
              Send all ({dispatchableCount})
            </button>
          )}
        </div>
      </div>

      {/* Status tabs — horizontal scroll on mobile */}
      <div className="flex gap-1 overflow-x-auto pb-1 scrollbar-hide">
        {STATUS_TABS.map(({ key, label }) => {
          const count = key === "all" ? orders.length
            : key === "paid" ? orders.filter((o) => ["paid","confirmed","dispatched","delivered"].includes(o.status)).length
            : orders.filter((o) => o.status === key).length;
          if (count === 0 && key !== "all") return null;
          return (
            <button key={key} onClick={() => setStatusFilter(key)}
              className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
                statusFilter === key
                  ? "bg-brand-green text-white"
                  : "bg-surface-2 text-text-muted hover:text-text"
              }`}>
              {label}
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                statusFilter === key ? "bg-white/20 text-white" : "bg-border text-text-muted"
              }`}>{count}</span>
            </button>
          );
        })}
      </div>

      {/* Orders table */}
      {filtered.length === 0 ? (
        <div className="py-10 text-center text-sm text-text-muted">No orders match this filter</div>
      ) : (
        <div className="overflow-x-auto -mx-5 px-5">
          <table className="w-full text-sm min-w-[520px]">
            <thead className="bg-surface-2">
              <tr>
                {["Guest", "Size", "Type", "Amount", "Status", "Date"].map((h) => (
                  <th key={h} className="text-left px-3 py-2.5 text-xs font-medium text-text-muted first:pl-0 last:pr-0">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((order) => {
                const { label, color } = formatOrderStatus(order.status);
                return (
                  <tr key={order.id}
                    className="hover:bg-surface-2/50 cursor-pointer"
                    onClick={() => window.location.href = `/dashboard/orders/${order.id}`}>
                    <td className="px-3 py-3 first:pl-0">
                      <div className="font-medium text-text">{order.guest_name}</div>
                      <div className="text-xs text-text-muted">{order.guest_phone}</div>
                    </td>
                    <td className="px-3 py-3 text-text-muted">{order.size}</td>
                    <td className="px-3 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full ${
                        order.delivery_type === "delivery" ? "bg-blue-50 text-blue-700" : "bg-gray-100 text-gray-600"
                      }`}>{order.delivery_type}</span>
                    </td>
                    <td className="px-3 py-3 font-medium text-text">{formatNaira(order.amount_paid)}</td>
                    <td className="px-3 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${color}`}>{label}</span>
                    </td>
                    <td className="px-3 py-3 text-text-muted whitespace-nowrap last:pr-0">{formatDate(order.created_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
