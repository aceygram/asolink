"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight } from "lucide-react";
import toast from "react-hot-toast";
import { createClient } from "@/lib/supabase";
import { hostProfileSchema, type HostProfileFormData } from "@/utils/validators";
import Logo from "@/components/Logo";

export default function OnboardingPage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [defaultPhone, setDefaultPhone] = useState("");

  useEffect(() => {
    try {
      const supabase = createClient();
      supabase.auth.getUser().then(({ data: { user } }) => {
        if (user?.user_metadata?.phone) setDefaultPhone(user.user_metadata.phone);
      });
    } catch { /* safe during SSR */ }
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<HostProfileFormData>({
    resolver: zodResolver(hostProfileSchema),
    values: { full_name: "", phone: defaultPhone },
  });

  const onSubmit = async (data: HostProfileFormData) => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Only send profile data — KYC (BVN/bank) is done separately
        // at /dashboard/verify when the host wants to withdraw
        body: JSON.stringify(data),
      });

      const result = await res.json();
      if (!res.ok) {
        toast.error(result.error || "Failed to save details");
        return;
      }

      router.push("/dashboard");
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      <div className="p-6">
        <Logo href="/" size="md" />
      </div>

      <div className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <h1 className="font-display text-2xl font-bold text-text">
              Welcome to AsoLink!
            </h1>
            <p className="text-text-muted mt-1">
              Tell us a bit about yourself to get started.
            </p>
          </div>

          <div className="card p-8">
            <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
              <div>
                <label className="block text-sm font-medium text-text mb-1.5">
                  Full name
                </label>
                <input
                  {...register("full_name")}
                  type="text"
                  placeholder="As it appears on your ID"
                  autoComplete="name"
                  className="input-base"
                />
                {errors.full_name && (
                  <p className="text-red-500 text-xs mt-1">{errors.full_name.message}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-text mb-1.5">
                  Phone number
                </label>
                <input
                  {...register("phone")}
                  type="tel"
                  placeholder="08012345678"
                  autoComplete="tel"
                  className="input-base"
                />
                {errors.phone && (
                  <p className="text-red-500 text-xs mt-1">{errors.phone.message}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="btn-primary flex items-center justify-center gap-2 mt-2"
              >
                {isLoading ? (
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>Go to dashboard <ArrowRight size={18} /></>
                )}
              </button>
            </form>
          </div>

          <p className="text-xs text-text-muted text-center mt-4">
            You can verify your identity later from your dashboard when you&apos;re ready to withdraw.
          </p>
        </div>
      </div>
    </div>
  );
}