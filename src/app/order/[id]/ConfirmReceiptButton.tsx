"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { CheckCircle } from "lucide-react";

export default function ConfirmReceiptButton({ orderId }: { orderId: string }) {
  const [step, setStep] = useState<"idle" | "otp_input" | "loading">("idle");
  const [otp, setOtp] = useState("");
  const [sendingOtp, setSendingOtp] = useState(false);
  const router = useRouter();

  const requestOtp = async () => {
    setSendingOtp(true);
    try {
      const res = await fetch("/api/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: orderId }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not send OTP");
        return;
      }
      toast.success("OTP sent to your phone!");
      setStep("otp_input");
    } catch {
      toast.error("Something went wrong");
    } finally {
      setSendingOtp(false);
    }
  };

  const confirmReceipt = async () => {
    if (otp.length !== 6) {
      toast.error("Enter the 6-digit code sent to your phone");
      return;
    }
    setStep("loading");
    try {
      const res = await fetch("/api/confirm-receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: orderId, otp }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Confirmation failed");
        setStep("otp_input");
        return;
      }
      toast.success("Receipt confirmed! Thank you 🎊");
      router.refresh();
    } catch {
      toast.error("Something went wrong");
      setStep("otp_input");
    }
  };

  if (step === "idle") {
    return (
      <button
        onClick={requestOtp}
        disabled={sendingOtp}
        className="btn-primary w-full flex items-center justify-center gap-2"
      >
        {sendingOtp ? (
          <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
        ) : (
          <CheckCircle size={16} />
        )}
        I have received my fabric
      </button>
    );
  }

  if (step === "otp_input") {
    return (
      <div className="space-y-3">
        <p className="text-sm text-text-muted">Enter the 6-digit code sent to your phone:</p>
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="000000"
          className="input-base text-center text-2xl tracking-widest font-bold"
        />
        <div className="flex gap-3">
          <button
            onClick={() => { setStep("idle"); setOtp(""); }}
            className="btn-secondary flex-1 text-sm py-2.5"
          >
            Cancel
          </button>
          <button
            onClick={confirmReceipt}
            className="btn-primary flex-1 flex items-center justify-center gap-2 text-sm py-2.5"
          >
            <CheckCircle size={15} /> Confirm
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center gap-2 py-3">
      <span className="w-5 h-5 border-2 border-brand-green/30 border-t-brand-green rounded-full animate-spin" />
      <span className="text-sm text-text-muted">Confirming receipt...</span>
    </div>
  );
}
