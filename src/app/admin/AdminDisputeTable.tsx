"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { CheckCircle, RotateCcw } from "lucide-react";
import { formatNaira, formatDate } from "@/utils/formatters";

interface Dispute {
  id: string;
  guest_name: string;
  guest_phone: string;
  amount_paid: number;
  status: string;
  created_at: string;
  events: { title: string; slug: string } | null;
}

export default function AdminDisputeTable({ disputes }: { disputes: Dispute[] }) {
  const [processing, setProcessing] = useState<string | null>(null);
  const router = useRouter();

  const handleResolve = async (orderId: string, resolution: "refund" | "release") => {
    setProcessing(orderId);
    try {
      const res = await fetch("/api/resolve-dispute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: orderId, resolution }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to resolve");
        return;
      }
      toast.success(resolution === "refund" ? "Refund initiated" : "Funds released to host");
      router.refresh();
    } catch {
      toast.error("Something went wrong");
    } finally {
      setProcessing(null);
    }
  };

  if (disputes.length === 0) {
    return (
      <div className="py-12 text-center">
        <CheckCircle size={32} className="text-green-500 mx-auto mb-3" />
        <p className="text-text-muted">No open disputes</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-surface-2">
          <tr>
            {["Guest", "Event", "Amount", "Date", "Actions"].map((h) => (
              <th key={h} className="text-left px-4 py-3 text-xs font-medium text-text-muted">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {disputes.map((d) => (
            <tr key={d.id} className="hover:bg-surface-2/50">
              <td className="px-4 py-3">
                <div className="font-medium text-text">{d.guest_name}</div>
                <div className="text-xs text-text-muted">{d.guest_phone}</div>
              </td>
              <td className="px-4 py-3 text-text-muted max-w-[200px] truncate">
                {d.events?.title ?? "—"}
              </td>
              <td className="px-4 py-3 font-medium text-text">{formatNaira(d.amount_paid)}</td>
              <td className="px-4 py-3 text-text-muted">{formatDate(d.created_at)}</td>
              <td className="px-4 py-3">
                <div className="flex gap-2">
                  <button
                    onClick={() => handleResolve(d.id, "refund")}
                    disabled={processing === d.id}
                    className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50 transition-colors disabled:opacity-50"
                  >
                    <RotateCcw size={12} /> Refund
                  </button>
                  <button
                    onClick={() => handleResolve(d.id, "release")}
                    disabled={processing === d.id}
                    className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-brand-green text-white hover:bg-brand-green-light transition-colors disabled:opacity-50"
                  >
                    <CheckCircle size={12} /> Release
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
