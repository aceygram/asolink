"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { CheckCircle, Mail, MessageSquare, RefreshCw } from "lucide-react";

type Step = "idle" | "sent" | "loading";

interface OtpSentInfo {
  method: "email" | "sms";
  hint?: string; // e.g. "jo***@gmail.com"
}

export default function ConfirmReceiptButton({ orderId }: { orderId: string }) {
  const [step, setStep] = useState<Step>("idle");
  const [otp, setOtp] = useState("");
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpInfo, setOtpInfo] = useState<OtpSentInfo | null>(null);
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
        toast.error(data.error || "Could not send confirmation code");
        return;
      }

      setOtpInfo({ method: data.method, hint: data.hint });
      setStep("sent");

      const msg = data.method === "email"
        ? `Code sent to ${data.hint ?? "your email"}`
        : "Code sent to your phone via SMS";
      toast.success(msg);
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setSendingOtp(false);
    }
  };

  const confirmReceipt = async () => {
    if (otp.length !== 6) {
      toast.error("Enter the 6-digit code");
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
        toast.error(data.error || "Confirmation failed. Check your code and try again.");
        setStep("sent");
        return;
      }

      toast.success("Receipt confirmed. Thank you!");
      router.refresh();
    } catch {
      toast.error("Something went wrong. Please try again.");
      setStep("sent");
    }
  };

  // ── Idle: show the main CTA ───────────────────────────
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
        {sendingOtp ? "Sending code..." : "I have received my fabric"}
      </button>
    );
  }

  // ── Sent: OTP input ───────────────────────────────────
  if (step === "sent") {
    const Icon = otpInfo?.method === "email" ? Mail : MessageSquare;
    const destination = otpInfo?.hint
      ?? (otpInfo?.method === "email" ? "your email" : "your phone");

    return (
      <div className="space-y-4">
        {/* Where the code was sent */}
        <div className="flex items-start gap-3 bg-brand-green/5 rounded-xl p-3">
          <div className="w-8 h-8 bg-brand-green/10 rounded-lg flex items-center justify-center shrink-0">
            <Icon size={15} className="text-brand-green" />
          </div>
          <div>
            <p className="text-sm font-medium text-text">
              Code sent to {destination}
            </p>
            <p className="text-xs text-text-muted mt-0.5">
              Enter the 6-digit code below. Expires in 10 minutes.
            </p>
          </div>
        </div>

        {/* OTP input — large digits for mobile */}
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="000000"
          className="input-base text-center text-3xl tracking-[0.5em] font-bold py-4"
          autoFocus
        />

        {/* Actions */}
        <div className="flex gap-3">
          <button
            onClick={requestOtp}
            disabled={sendingOtp}
            className="flex items-center justify-center gap-1.5 text-sm text-text-muted hover:text-text border border-border px-4 py-2.5 rounded-xl hover:bg-surface-2 transition-all disabled:opacity-50 shrink-0"
          >
            {sendingOtp
              ? <span className="w-3 h-3 border border-current/30 border-t-current rounded-full animate-spin" />
              : <RefreshCw size={13} />}
            Resend
          </button>

          <button
            onClick={confirmReceipt}
            className="btn-primary flex-1 flex items-center justify-center gap-2"
          >
            <CheckCircle size={16} /> Confirm receipt
          </button>
        </div>
      </div>
    );
  }

  // ── Loading: confirming ───────────────────────────────
  return (
    <div className="flex items-center justify-center gap-2 py-4">
      <span className="w-5 h-5 border-2 border-brand-green/30 border-t-brand-green rounded-full animate-spin" />
      <span className="text-sm text-text-muted">Confirming receipt...</span>
    </div>
  );
}
