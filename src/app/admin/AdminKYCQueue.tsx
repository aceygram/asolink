"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { CheckCircle, XCircle, User, Building } from "lucide-react";
import { formatDate } from "@/utils/formatters";

interface PendingHost {
  id: string;
  full_name: string;
  phone: string;
  bank_account_number: string;
  account_name: string;
  bank_code: string;
  created_at: string;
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
      if (!res.ok) {
        toast.error(data.error || "Action failed");
        return;
      }
      toast.success(action === "verify" ? "Host verified ✓" : "Host rejected");
      router.refresh();
    } catch {
      toast.error("Something went wrong");
    } finally {
      setProcessing(null);
    }
  };

  if (hosts.length === 0) {
    return (
      <div className="py-12 text-center">
        <CheckCircle size={32} className="text-green-500 mx-auto mb-3" />
        <p className="text-text-muted">No pending verifications 🎉</p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-border">
      {hosts.map((host) => (
        <div key={host.id} className="px-6 py-4 flex items-center gap-4">
          <div className="w-10 h-10 bg-surface-2 rounded-full flex items-center justify-center shrink-0">
            <User size={18} className="text-text-muted" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-medium text-text">{host.full_name}</div>
            <div className="text-xs text-text-muted mt-0.5 flex items-center gap-3 flex-wrap">
              <span>{host.phone}</span>
              <span>·</span>
              <span className="flex items-center gap-1">
                <Building size={11} />
                {host.account_name} – {host.bank_account_number}
              </span>
              <span>·</span>
              <span>Applied {formatDate(host.created_at)}</span>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              onClick={() => handleAction(host.id, "reject")}
              disabled={processing === host.id}
              className="flex items-center gap-1.5 text-sm px-3 py-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50"
            >
              <XCircle size={14} /> Reject
            </button>
            <button
              onClick={() => handleAction(host.id, "verify")}
              disabled={processing === host.id}
              className="flex items-center gap-1.5 text-sm px-3 py-2 rounded-xl bg-brand-green text-white hover:bg-brand-green-light transition-colors disabled:opacity-50"
            >
              {processing === host.id ? (
                <span className="w-3 h-3 border border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <CheckCircle size={14} />
              )}
              Verify
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
