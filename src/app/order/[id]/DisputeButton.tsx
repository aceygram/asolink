"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { AlertTriangle } from "lucide-react";

export default function DisputeButton({ orderId }: { orderId: string }) {
  const [loading, setLoading] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const router = useRouter();

  const handleDispute = async () => {
    if (!confirmed) {
      setConfirmed(true);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/raise-dispute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: orderId }),
      });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error || "Failed to raise dispute"); return; }
      toast.success("Dispute raised. We'll review within 48 hours.");
      router.refresh();
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
      setConfirmed(false);
    }
  };

  return (
    <button
      onClick={handleDispute}
      disabled={loading}
      className={`w-full flex items-center justify-center gap-2 text-sm py-2.5 rounded-xl border transition-all ${
        confirmed
          ? "bg-red-600 text-white border-red-600"
          : "border-red-300 text-red-600 hover:bg-red-50"
      }`}
    >
      {loading
        ? <span className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />
        : <AlertTriangle size={15} />}
      {loading ? "Submitting..." : confirmed ? "Tap again to confirm dispute" : "Raise a dispute"}
    </button>
  );
}
