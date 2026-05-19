"use client";

import { useEffect, useState, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle, XCircle, Clock, ArrowRight, Loader, RefreshCw } from "lucide-react";
import Logo from "@/components/Logo";

type Status = "loading" | "success" | "failed" | "pending";

export default function PaymentVerifyPage() {
  const params = useParams();
  // useParams can return string | string[] — safely coerce to string
  const reference = Array.isArray(params.reference)
    ? params.reference[0]
    : (params.reference as string | undefined);

  const router = useRouter();
  const [status, setStatus] = useState<Status>("loading");
  const [orderId, setOrderId] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const attemptsRef = useRef(0);
  const verifyRef = useRef<() => Promise<void>>();

  useEffect(() => {
    if (!reference) {
      setStatus("failed");
      setErrorDetail("No payment reference found in the URL.");
      return;
    }

    // Relaxed validation — allow both uppercase and lowercase,
    // and any character Paystack might include in the reference
    const sanitised = reference.trim().slice(0, 100);
    if (!sanitised) {
      setStatus("failed");
      setErrorDetail("Invalid payment reference.");
      return;
    }

    verifyRef.current = async () => {
      try {
        const res = await fetch(
          `/api/verify-payment?reference=${encodeURIComponent(sanitised)}`,
          { cache: "no-store" }
        );

        // Handle non-JSON responses gracefully
        const text = await res.text();
        let data: { status: string; order_id?: string } = { status: "pending" };
        try {
          data = JSON.parse(text);
        } catch {
          console.error("[verify] non-JSON response:", text.slice(0, 100));
        }

        if (data.status === "success") {
          setStatus("success");
          setOrderId(data.order_id ?? null);
        } else if (data.status === "failed") {
          setStatus("failed");
          setErrorDetail("Your payment did not complete. You have not been charged.");
        } else if (data.status === "not_found") {
          // Order not in DB yet — could still be processing, retry
          attemptsRef.current += 1;
          if (attemptsRef.current >= 10) {
            setStatus("pending");
          } else {
            setTimeout(() => verifyRef.current?.(), 2500);
          }
        } else {
          // status === "pending"
          attemptsRef.current += 1;
          if (attemptsRef.current >= 10) {
            setStatus("pending");
          } else {
            setTimeout(() => verifyRef.current?.(), 2500);
          }
        }
      } catch (err) {
        console.error("[verify] fetch error:", err);
        // Network error — retry a few more times before giving up
        attemptsRef.current += 1;
        if (attemptsRef.current >= 5) {
          setStatus("failed");
          setErrorDetail("Could not connect to our server. Please check your connection.");
        } else {
          setTimeout(() => verifyRef.current?.(), 3000);
        }
      }
    };

    verifyRef.current();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reference]);

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      {/* Header */}
      <div className="p-5 border-b border-border bg-white">
        <Logo href="/" size="md" />
      </div>

      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm text-center">

          {/* ── Loading ──────────────────────────── */}
          {status === "loading" && (
            <div className="animate-fade-in">
              <div className="w-20 h-20 bg-brand-green/10 rounded-full flex items-center justify-center mx-auto mb-6">
                <Loader size={36} className="text-brand-green animate-spin" />
              </div>
              <h2 className="font-display text-2xl font-bold text-text mb-2">
                Confirming your payment
              </h2>
              <p className="text-text-muted text-sm mb-5">
                Please wait while we verify your payment with Paystack. This usually takes a few seconds.
              </p>
              {/* Progress dots */}
              <div className="flex justify-center gap-1.5">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="w-2 h-2 bg-brand-green rounded-full animate-bounce"
                    style={{ animationDelay: `${i * 0.2}s` }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* ── Success ──────────────────────────── */}
          {status === "success" && (
            <div className="animate-fade-in">
              <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
                <CheckCircle size={40} className="text-green-600" />
              </div>
              <h2 className="font-display text-2xl font-bold text-text mb-2">
                Payment confirmed
              </h2>
              <p className="text-text-muted text-sm mb-3">
                Your Aso-Ebi order is confirmed.
              </p>
              <p className="text-text-muted text-sm mb-8">
                Check your WhatsApp or SMS — we have sent you your order link.
              </p>
              {orderId ? (
                <Link
                  href={`/order/${orderId}`}
                  className="btn-primary inline-flex items-center justify-center gap-2"
                >
                  View your order <ArrowRight size={18} />
                </Link>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-text-muted">
                    Your order link was sent via SMS. If you did not receive it, tap below.
                  </p>
                  <Link href="/find-order" className="btn-secondary inline-flex items-center justify-center gap-2 w-full">
                    <RefreshCw size={16} /> Find my order
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* ── Failed ───────────────────────────── */}
          {status === "failed" && (
            <div className="animate-fade-in">
              <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-6">
                <XCircle size={40} className="text-red-500" />
              </div>
              <h2 className="font-display text-2xl font-bold text-text mb-2">
                Payment not completed
              </h2>
              <p className="text-text-muted text-sm mb-3">
                {errorDetail ?? "Your payment could not be confirmed."}
              </p>
              <p className="text-text-muted text-sm mb-8">
                If money left your account, contact us at{" "}
                <a href="mailto:hello@asolink.ng" className="text-brand-green hover:underline">
                  hello@asolink.ng
                </a>{" "}
                with your bank reference and we will sort it out.
              </p>
              <div className="flex flex-col gap-3">
                <button
                  onClick={() => router.back()}
                  className="btn-primary flex items-center justify-center gap-2"
                >
                  <RefreshCw size={16} /> Try again
                </button>
                <Link href="/find-order" className="btn-secondary flex items-center justify-center gap-2">
                  <CheckCircle size={16} /> Check if payment went through
                </Link>
              </div>
            </div>
          )}

          {/* ── Still processing ─────────────────── */}
          {status === "pending" && (
            <div className="animate-fade-in">
              <div className="w-20 h-20 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-6">
                <Clock size={40} className="text-amber-500" />
              </div>
              <h2 className="font-display text-2xl font-bold text-text mb-2">
                Still processing
              </h2>
              <p className="text-text-muted text-sm mb-3">
                Your payment is taking a little longer than usual to confirm.
              </p>
              <p className="text-text-muted text-sm mb-8">
                You will receive an SMS once your payment clears — usually within a few minutes.
                If you were charged, your order will be confirmed automatically.
              </p>
              <div className="flex flex-col gap-3">
                <Link href="/find-order" className="btn-primary flex items-center justify-center gap-2">
                  <CheckCircle size={16} /> Check my order status
                </Link>
                <button
                  onClick={() => {
                    attemptsRef.current = 0;
                    setStatus("loading");
                    setTimeout(() => verifyRef.current?.(), 500);
                  }}
                  className="btn-secondary flex items-center justify-center gap-2"
                >
                  <RefreshCw size={16} /> Check again
                </button>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
