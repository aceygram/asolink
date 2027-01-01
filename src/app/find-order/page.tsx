"use client";

import { useState } from "react";
import Link from "next/link";
import Logo from "@/components/Logo";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import {
  Mail, ArrowRight, CheckCircle, Package,
  Clock, Truck, MapPin, ChevronRight,
} from "lucide-react";
import { formatNaira, formatDate } from "@/utils/formatters";

// ── Schemas ───────────────────────────────────────────────
const emailSchema = z.object({
  email: z.string().email("Enter a valid email address"),
});
const otpSchema = z.object({
  otp: z.string().length(6, "Enter the 6-digit code").regex(/^\d+$/, "Digits only"),
});

type EmailForm = z.infer<typeof emailSchema>;
type OtpForm = z.infer<typeof otpSchema>;

// ── Types ─────────────────────────────────────────────────
type Order = {
  id: string;
  size: string;
  delivery_type: string;
  amount_naira: number;
  status: string;
  created_at: string;
  event_title: string;
  event_slug: string;
  event_deadline: string;
  pickup_address: string;
  checkout_url: string | null;
};

// ── Step machine ──────────────────────────────────────────
type Step = "email" | "otp" | "orders";

const STATUS_LABELS: Record<string, { label: string; className: string }> = {
  pending:    { label: "Tap to pay",  className: "bg-amber-100 text-amber-800" },
  paid:       { label: "Paid",        className: "bg-blue-50 text-blue-700" },
  confirmed:  { label: "Confirmed",   className: "bg-indigo-50 text-indigo-700" },
  dispatched: { label: "Fabric sent", className: "bg-amber-50 text-amber-700" },
  delivered:  { label: "Received",    className: "bg-green-50 text-green-700" },
  disputed:   { label: "Disputed",    className: "bg-red-50 text-red-700" },
  refunded:   { label: "Refunded",    className: "bg-gray-100 text-gray-600" },
};

export default function FindOrderPage() {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);

  // ── Email form ─────────────────────────────────────────
  const emailForm = useForm<EmailForm>({ resolver: zodResolver(emailSchema) });
  const otpForm   = useForm<OtpForm>({   resolver: zodResolver(otpSchema) });

  const onSubmitEmail = async (data: EmailForm) => {
    try {
      const res = await fetch("/api/find-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: data.email }),
      });
      // Always advance to OTP step — prevents email enumeration
      if (res.ok || res.status === 422) {
        setEmail(data.email);
        setStep("otp");
      } else {
        const j = await res.json().catch(() => ({}));
        toast.error(typeof j.error === "string" ? j.error : "Something went wrong");
      }
    } catch {
      toast.error("Network error. Please try again.");
    }
  };

  const onSubmitOtp = async (data: OtpForm) => {
    try {
      const res = await fetch("/api/find-order-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp: data.otp }),
      });
      const j = await res.json();
      if (!res.ok) {
        const msg = typeof j.error === "string" ? j.error : "Verification failed";
        otpForm.setError("otp", { message: msg });
        return;
      }
      setOrders(j.orders ?? []);
      setStep("orders");
    } catch {
      toast.error("Network error. Please try again.");
    }
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      {/* Header */}
      <div className="bg-white border-b border-border">
        <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between">
          <Logo href="/" size="sm" />
          {step !== "email" && (
            <button
              onClick={() => { setStep("email"); otpForm.reset(); setOrders([]); }}
              className="text-sm text-text-muted hover:text-text transition-colors"
            >
              ← Start over
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 flex items-start justify-center px-4 py-12">
        <div className="w-full max-w-sm">

          {/* ── Step 1: Email ──────────────────────────── */}
          {step === "email" && (
            <>
              <div className="text-center mb-8">
                <div className="w-16 h-16 bg-brand-green/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Mail size={28} className="text-brand-green" />
                </div>
                <h1 className="font-display text-2xl font-bold text-text">Find your orders</h1>
                <p className="text-text-muted mt-2 text-sm leading-relaxed">
                  Enter the email you used at checkout. We&apos;ll send a one-time code to verify it&apos;s you.
                </p>
              </div>

              <div className="card p-6">
                <form onSubmit={emailForm.handleSubmit(onSubmitEmail)} className="space-y-4" noValidate>
                  <div>
                    <label className="block text-sm font-medium text-text mb-1.5">
                      Email address
                    </label>
                    <input
                      {...emailForm.register("email")}
                      type="email"
                      placeholder="your@email.com"
                      autoComplete="email"
                      className="input-base"
                    />
                    {emailForm.formState.errors.email && (
                      <p className="text-red-500 text-xs mt-1">
                        {emailForm.formState.errors.email.message}
                      </p>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={emailForm.formState.isSubmitting}
                    className="btn-primary w-full flex items-center justify-center gap-2"
                  >
                    {emailForm.formState.isSubmitting ? (
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <><ArrowRight size={16} /> Send verification code</>
                    )}
                  </button>
                </form>
              </div>

              <p className="text-center text-xs text-text-muted mt-4">
                No account needed. Your email is only used to verify your identity.
              </p>
            </>
          )}

          {/* ── Step 2: OTP ────────────────────────────── */}
          {step === "otp" && (
            <>
              <div className="text-center mb-8">
                <div className="w-16 h-16 bg-brand-green/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Mail size={28} className="text-brand-green" />
                </div>
                <h1 className="font-display text-2xl font-bold text-text">Check your email</h1>
                <p className="text-text-muted mt-2 text-sm leading-relaxed">
                  We sent a 6-digit code to{" "}
                  <strong className="text-text">{email}</strong>.
                  Enter it below.
                </p>
              </div>

              <div className="card p-6">
                <form onSubmit={otpForm.handleSubmit(onSubmitOtp)} className="space-y-4" noValidate>
                  <div>
                    <label className="block text-sm font-medium text-text mb-1.5">
                      Verification code
                    </label>
                    <input
                      {...otpForm.register("otp")}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      placeholder="000000"
                      autoComplete="one-time-code"
                      autoFocus
                      className="input-base text-center text-2xl font-mono tracking-widest"
                      onChange={(e) => {
                        const clean = e.target.value.replace(/\D/g, "").slice(0, 6);
                        otpForm.setValue("otp", clean, { shouldValidate: true });
                      }}
                    />
                    {otpForm.formState.errors.otp && (
                      <p className="text-red-500 text-xs mt-1 text-center">
                        {otpForm.formState.errors.otp.message}
                      </p>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={otpForm.formState.isSubmitting}
                    className="btn-primary w-full flex items-center justify-center gap-2"
                  >
                    {otpForm.formState.isSubmitting ? (
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <><CheckCircle size={16} /> Verify &amp; view orders</>
                    )}
                  </button>
                </form>
              </div>

              <div className="text-center mt-4 space-y-2">
                <p className="text-xs text-text-muted">
                  Code expires in 10 minutes.
                </p>
                <button
                  onClick={() => { setStep("email"); otpForm.reset(); }}
                  className="text-xs text-brand-green hover:underline"
                >
                  Use a different email
                </button>
              </div>
            </>
          )}

          {/* ── Step 3: Orders list ────────────────────── */}
          {step === "orders" && (
            <>
              <div className="mb-6">
                <h1 className="font-display text-2xl font-bold text-text">Your orders</h1>
                <p className="text-text-muted text-sm mt-1">
                  {orders.length === 0
                    ? "No orders found for this email."
                    : `${orders.length} order${orders.length === 1 ? "" : "s"} found`}
                </p>
              </div>

              {orders.length === 0 ? (
                <div className="card p-8 text-center">
                  <Package size={32} className="text-text-muted mx-auto mb-3" />
                  <p className="text-sm text-text-muted">
                    No orders found for{" "}
                    <strong className="text-text">{email}</strong>.
                  </p>
                  <p className="text-xs text-text-muted mt-2">
                    Did you use a different email at checkout?
                  </p>
                  <button
                    onClick={() => setStep("email")}
                    className="mt-4 btn-secondary text-sm w-full"
                  >
                    Try a different email
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {orders.map((order) => {
                    const statusInfo = STATUS_LABELS[order.status] ?? { label: order.status, className: "bg-gray-100 text-gray-600" };
                    return (
                      <Link
                        key={order.id}
                        href={order.status === "pending"
                          ? order.checkout_url ?? `/e/${order.event_slug}`
                          : `/order/${order.id}`}
                        className="card p-4 block hover:border-brand-green/30 hover:shadow-sm transition-all group"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-text text-sm truncate">
                              {order.event_title}
                            </div>
                            <div className="text-xs text-text-muted mt-0.5">
                              Size {order.size} · {formatNaira(order.amount_naira)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusInfo.className}`}>
                              {statusInfo.label}
                            </span>
                            <ChevronRight size={14} className="text-text-muted group-hover:text-brand-green transition-colors" />
                          </div>
                        </div>
                        <div className="flex items-center gap-3 mt-3 pt-3 border-t border-border text-xs text-text-muted">
                          {order.delivery_type === "delivery" ? (
                            <span className="flex items-center gap-1">
                              <Truck size={11} /> Home delivery
                            </span>
                          ) : (
                            <span className="flex items-center gap-1">
                              <MapPin size={11} /> Pickup
                            </span>
                          )}
                          <span>·</span>
                          <span className="flex items-center gap-1">
                            <Clock size={11} /> {formatDate(order.event_deadline)}
                          </span>
                          <span>·</span>
                          <span className="font-mono">#{order.id.slice(0, 8).toUpperCase()}</span>
                        </div>
                      </Link>
                    );
                  })}

                  <p className="text-xs text-text-muted text-center pt-2">
                    Missing an order?{" "}
                    <a href="mailto:hello@asolink.ng" className="text-brand-green hover:underline">
                      Contact support
                    </a>
                  </p>
                </div>
              )}
            </>
          )}

        </div>
      </div>
    </div>
  );
}