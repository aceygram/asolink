"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { ArrowLeft, Mail, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase";

const schema = z.object({
  email: z.string().email("Enter a valid email address"),
});

type FormData = z.infer<typeof schema>;

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const onSubmit = async (data: FormData) => {
    setIsLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(data.email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });

      // Always show success to prevent email enumeration attacks
      if (error) {
        console.error("[forgot-password]", error.message);
      }
      setSent(true);
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      <div className="p-6">
        <Link href="/" className="font-display text-xl font-bold text-brand-green">
          Aso<span className="text-brand-gold">Link</span>
        </Link>
      </div>

      <div className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-sm text-text-muted hover:text-text mb-6 transition-colors"
          >
            <ArrowLeft size={15} /> Back to login
          </Link>

          {!sent ? (
            <>
              <div className="text-center mb-8">
                <div className="w-14 h-14 bg-brand-green/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Mail size={24} className="text-brand-green" />
                </div>
                <h1 className="font-display text-3xl font-bold text-text">Forgot password?</h1>
                <p className="text-text-muted mt-2">
                  Enter your email and we&apos;ll send a reset link.
                </p>
              </div>

              <div className="card p-8">
                <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
                  <div>
                    <label className="block text-sm font-medium text-text mb-1.5">Email address</label>
                    <input
                      {...register("email")}
                      type="email"
                      placeholder="you@email.com"
                      autoComplete="email"
                      className="input-base"
                    />
                    {errors.email && (
                      <p className="text-red-500 text-xs mt-1">{errors.email.message}</p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="btn-primary flex items-center justify-center gap-2"
                  >
                    {isLoading ? (
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>Send reset link <ArrowRight size={16} /></>
                    )}
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="card p-8 text-center">
              <div className="text-5xl mb-5">📬</div>
              <h2 className="font-display text-2xl font-bold text-text mb-3">Check your inbox</h2>
              <p className="text-text-muted leading-relaxed mb-6">
                If an account exists for that email, we&apos;ve sent a password reset link. 
                Check your spam folder if you don&apos;t see it within a few minutes.
              </p>
              <Link href="/login" className="btn-primary inline-flex items-center gap-2">
                Back to login
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
