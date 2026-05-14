"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Wallet } from "lucide-react";
import { formatNaira } from "@/utils/formatters";

export default function PayoutButton({ balance }: { balance: number }) {
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handlePayout = async () => {
    if (!confirm(`Request payout of ${formatNaira(balance)}? Funds will be sent to your registered bank account.`)) return;

    setLoading(true);
    try {
      const res = await fetch("/api/request-payout", { method: "POST" });
      const data = await res.json();

      if (!res.ok) {
        toast.error(data.error || "Payout failed. Please try again.");
        return;
      }

      toast.success("Payout requested! Funds will arrive within 24 hours.");
      router.refresh();
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      onClick={handlePayout}
      disabled={loading}
      className="btn-primary flex items-center gap-2 text-sm shrink-0"
    >
      {loading ? (
        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
      ) : (
        <Wallet size={16} />
      )}
      Request Payout
    </button>
  );
}
