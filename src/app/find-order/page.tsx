"use client";

import { useState } from "react";
import Logo from "@/components/Logo";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Phone, MessageSquare, Smartphone } from "lucide-react";
import toast from "react-hot-toast";

const schema = z.object({
  phone: z.string().trim().regex(
    /^(\+?234|0)(7[0-9]|8[0-1]|9[0-1])[0-9]{8}$/,
    "Enter a valid Nigerian phone number"
  ),
});

type FormData = z.infer<typeof schema>;

export default function FindOrderPage() {
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  const onSubmit = async (data: FormData) => {
    setLoading(true);
    try {
      const res = await fetch("/api/find-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      // Always show sent — prevents phone enumeration
      if (res.ok || res.status === 422) setSent(true);
      else toast.error("Something went wrong. Please try again.");
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      {/* Header */}
      <div className="bg-white border-b border-border">
        <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between">
          <Logo href="/" size="sm" />
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          {!sent ? (
            <>
              <div className="text-center mb-8">
                <div className="w-16 h-16 bg-brand-green/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Phone size={28} className="text-brand-green" />
                </div>
                <h1 className="font-display text-2xl font-bold text-text">Find your order</h1>
                <p className="text-text-muted mt-2 text-sm leading-relaxed">
                  Enter the phone number you used when you paid. We&apos;ll SMS you links to all your orders — no account needed.
                </p>
              </div>

              <div className="card p-6">
                <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
                  <div>
                    <label className="block text-sm font-medium text-text mb-1.5">
                      Your phone number
                    </label>
                    <input
                      {...register("phone")}
                      type="tel"
                      placeholder="08012345678"
                      inputMode="tel"
                      autoComplete="tel"
                      className="input-base text-lg tracking-wide"
                    />
                    {errors.phone && (
                      <p className="text-red-500 text-xs mt-1">{errors.phone.message}</p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-primary w-full flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <><MessageSquare size={16} /> Send my order links</>
                    )}
                  </button>
                </form>
              </div>

              <p className="text-center text-xs text-text-muted mt-4">
                Your phone number is only used to find your orders. We don&apos;t store it.
              </p>
            </>
          ) : (
            <div className="card p-8 text-center">
              <div className="w-16 h-16 bg-surface-2 rounded-2xl flex items-center justify-center mx-auto mb-5"><Smartphone size={28} className="text-text-muted" /></div>
              <h2 className="font-display text-2xl font-bold text-text mb-3">
                Check your SMS!
              </h2>
              <p className="text-text-muted text-sm leading-relaxed mb-6">
                If we found any paid orders for that number, you&apos;ll receive an SMS with links within a few seconds.
              </p>
              <p className="text-xs text-text-muted mb-6">
                No message? Check you used the same number you paid with, or contact{" "}
                <a href="mailto:hello@asolink.ng" className="text-brand-green hover:underline">
                  hello@asolink.ng
                </a>
              </p>
              <button
                onClick={() => setSent(false)}
                className="btn-secondary text-sm w-full"
              >
                Try a different number
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
