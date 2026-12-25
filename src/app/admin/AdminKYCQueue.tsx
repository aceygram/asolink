"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { CheckCircle, XCircle, Phone, Building, Calendar } from "lucide-react";
import { formatDate } from "@/utils/formatters";

interface PendingHost {
  id: string; full_name: string; phone: string;
  bank_account_number: string; account_name: string;
  bank_name: string; bank_code: string; created_at: string;
}

export default function AdminKYCQueue({ hosts }: { hosts: PendingHost[] }) {
  const [processing, setProcessing] = useState<string | null>(null);
  const router = useRouter();

  const handleAction = async (hostId: string, action: "verify" | "reject") => {
    setProcessing(hostId);
    try {
      const res = await fetch("/api/verify-kyc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ host_id: hostId, action }),
      });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error || "Action failed"); return; }
      toast.success(action === "verify" ? "Host verified" : "Host rejected");
      router.refresh();
    } catch { toast.error("Something went wrong"); }
    finally { setProcessing(null); }
  };

  if (hosts.length === 0) {
    return (
      <div className="py-10 text-center">
        <CheckCircle size={28} className="text-green-500 mx-auto mb-2" />
        <p className="text-text-muted text-sm">No pending verifications</p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-border">
      {hosts.map((host) => (
        <div key={host.id} className="p-4 space-y-3">
          {/* Host info — stacked on mobile */}
          <div>
            <div className="font-medium text-text">{host.full_name}</div>
            <div className="text-xs text-text-muted mt-1 space-y-0.5">
              <div className="flex items-center gap-1"><Phone size={11} /> {host.phone}</div>
              <div className="flex items-center gap-1"><Building size={11} /> {host.account_name} — {host.bank_account_number} ({host.bank_name})</div>
              <div className="flex items-center gap-1"><Calendar size={11} /> Applied {formatDate(host.created_at)}</div>
            </div>
          </div>
          {/* Action buttons — full width on mobile */}
          <div className="flex gap-2">
            <button
              onClick={() => handleAction(host.id, "reject")}
              disabled={processing === host.id}
              className="flex-1 flex items-center justify-center gap-1.5 text-sm py-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              <XCircle size={14} /> Reject
            </button>
            <button
              onClick={() => handleAction(host.id, "verify")}
              disabled={processing === host.id}
              className="flex-1 flex items-center justify-center gap-1.5 text-sm py-2 rounded-xl bg-brand-green text-white hover:bg-brand-green-light disabled:opacity-50"
            >
              {processing === host.id
                ? <span className="w-3 h-3 border border-white/30 border-t-white rounded-full animate-spin" />
                : <CheckCircle size={14} />}
              Verify
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
