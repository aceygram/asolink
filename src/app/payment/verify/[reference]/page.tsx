"use client";

import { useEffect, useState, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle, XCircle, Clock, ArrowRight } from "lucide-react";

type Status = "loading" | "success" | "failed" | "pending";

export default function PaymentVerifyPage() {
  const { reference } = useParams<{ reference: string }>();
  const router = useRouter();
  const [status, setStatus] = useState<Status>("loading");
  const [orderId, setOrderId] = useState<string | null>(null);
  const attemptsRef = useRef(0);

  useEffect(() => {
    if (!reference) return;

    // Validate reference format client-side before making request
    if (!/^[A-Z0-9-]+$/.test(reference) || reference.length > 60) {
      setStatus("failed");
      return;
    }

    const verify = async () => {
      try {
        const res = await fetch(
          `/api/verify-payment?reference=${encodeURIComponent(reference)}`
        );
        const data = await res.json();

        if (data.status === "success") {
          setStatus("success");
          setOrderId(data.order_id);
        } else if (data.status === "failed") {
          setStatus("failed");
        } else {
          // Still pending — retry up to 8 times
          attemptsRef.current += 1;
          if (attemptsRef.current >= 8) {
            setStatus("pending");
          } else {
            setTimeout(verify, 2000);
          }
        }
      } catch {
        setStatus("failed");
      }
    };

    verify();
  }, [reference]);

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      <div className="p-6 border-b border-border bg-white">
        <Link href="/" className="font-display text-xl font-bold text-brand-green">
          Aso<span className="text-brand-gold">Link</span>
        </Link>
      </div>

      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm text-center">
          {status === "loading" && (
            <>
              <div className="w-20 h-20 bg-brand-green/10 rounded-full flex items-center justify-center mx-auto mb-6">
                <span className="w-8 h-8 border-3 border-brand-green/30 border-t-brand-green rounded-full animate-spin" />
              </div>
              <h2 className="font-display text-2xl font-bold text-text mb-2">
                Confirming payment...
              </h2>
              <p className="text-text-muted text-sm">
                Please wait while we verify your payment with Paystack.
              </p>
              <div className="mt-4 flex justify-center gap-1">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="w-2 h-2 bg-brand-green rounded-full animate-bounce"
                    style={{ animationDelay: `${i * 0.2}s` }}
                  />
                ))}
              </div>
            </>
          )}

          {status === "success" && (
            <>
              <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6 animate-fade-in">
                <CheckCircle size={40} className="text-green-600" />
              </div>
              <h2 className="font-display text-2xl font-bold text-text mb-2">
                Payment confirmed! 🎉
              </h2>
              <p className="text-text-muted text-sm mb-8">
                Your Aso-Ebi order is confirmed. Check your WhatsApp/SMS for your receipt.
              </p>
              {orderId && (
                <Link
                  href={`/order/${orderId}`}
                  className="btn-primary inline-flex items-center gap-2"
                >
                  View your order <ArrowRight size={18} />
                </Link>
              )}
            </>
          )}

          {status === "failed" && (
            <>
              <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-6">
                <XCircle size={40} className="text-red-500" />
              </div>
              <h2 className="font-display text-2xl font-bold text-text mb-2">
                Payment failed
              </h2>
              <p className="text-text-muted text-sm mb-8">
                Your payment could not be processed. You have not been charged. Please try again.
              </p>
              <button
                onClick={() => router.back()}
                className="btn-primary"
              >
                Try again
              </button>
            </>
          )}

          {status === "pending" && (
            <>
              <div className="w-20 h-20 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-6">
                <Clock size={40} className="text-amber-500" />
              </div>
              <h2 className="font-display text-2xl font-bold text-text mb-2">
                Payment is processing
              </h2>
              <p className="text-text-muted text-sm mb-8">
                Your payment is still being confirmed. You&apos;ll receive an SMS once it clears.
                This usually takes a few minutes.
              </p>
              <Link href="/dashboard" className="btn-secondary">
                Check later
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
