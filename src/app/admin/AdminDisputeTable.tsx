"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { CheckCircle, RotateCcw, Phone, Tag, Banknote } from "lucide-react";
import { formatNaira, formatDate } from "@/utils/formatters";

interface Dispute {
  id: string; guest_name: string; guest_phone: string;
  amount_paid: number; status: string; created_at: string;
  events: { title: string; slug: string } | null;
}

export default function AdminDisputeTable({ disputes }: { disputes: Dispute[] }) {
  const [processing, setProcessing] = useState<string | null>(null);
  const router = useRouter();

  const handleResolve = async (orderId: string, resolution: "refund" | "release") => {
    if (!confirm(`Are you sure you want to ${resolution} this order?`)) return;
    setProcessing(orderId);
    try {
      const res = await fetch("/api/resolve-dispute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: orderId, resolution }),
      });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error || "Failed"); return; }
      toast.success(resolution === "refund" ? "Refund initiated" : "Funds released");
      router.refresh();
    } catch { toast.error("Something went wrong"); }
    finally { setProcessing(null); }
  };

  if (disputes.length === 0) {
    return (
      <div className="py-10 text-center">
        <CheckCircle size={28} className="text-green-500 mx-auto mb-2" />
        <p className="text-text-muted text-sm">No open disputes</p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-border">
      {disputes.map((d) => (
        <div key={d.id} className="p-4 space-y-3">
          <div>
            <div className="font-medium text-text">{d.guest_name}</div>
            <div className="text-xs text-text-muted mt-1 space-y-0.5">
              <div className="flex items-center gap-1"><Phone size={11} /> {d.guest_phone}</div>
              {d.events && <div className="flex items-center gap-1"><Tag size={11} /> {d.events.title}</div>}
              <div className="flex items-center gap-1"><Banknote size={11} /> {formatNaira(d.amount_paid)} · {formatDate(d.created_at)}</div>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => handleResolve(d.id, "refund")}
              disabled={processing === d.id}
              className="flex-1 flex items-center justify-center gap-1.5 text-xs py-2 rounded-xl border border-amber-200 text-amber-700 hover:bg-amber-50 disabled:opacity-50"
            >
              <RotateCcw size={12} /> Refund guest
            </button>
            <button
              onClick={() => handleResolve(d.id, "release")}
              disabled={processing === d.id}
              className="flex-1 flex items-center justify-center gap-1.5 text-xs py-2 rounded-xl bg-brand-green text-white hover:bg-brand-green-light disabled:opacity-50"
            >
              {processing === d.id
                ? <span className="w-3 h-3 border border-white/30 border-t-white rounded-full animate-spin" />
                : <CheckCircle size={12} />}
              Release to host
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
