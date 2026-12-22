"use client";

// ============================================================
// /dashboard/verify
// Identity verification — BVN + bank account.
// Hosts reach this page when they want to withdraw earnings.
// Not shown during onboarding; completely voluntary until payout.
// ============================================================

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import {
  ArrowLeft, Shield, Eye, EyeOff, CheckCircle, ArrowRight,
} from "lucide-react";
import toast from "react-hot-toast";
import { kycSchema, type KYCFormData } from "@/utils/validators";

type Bank = { name: string; code: string };

export default function VerifyPage() {
  const router = useRouter();
  const [banks, setBanks] = useState<Bank[]>([]);
  const [showBVN, setShowBVN] = useState(false);
  const [resolvedAccountName, setResolvedAccountName] = useState("");
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<KYCFormData>({ resolver: zodResolver(kycSchema) });

  const accountNumber = watch("bank_account_number");
  const bankCode = watch("bank_code");

  useEffect(() => {
    fetch("/api/banks")
      .then((r) => r.json())
      .then((d) => setBanks(d.banks || []))
      .catch(() => {});
  }, []);

  // Auto-resolve account name when 10-digit number + bank selected
  useEffect(() => {
    setResolvedAccountName("");
    setResolveError("");
    if (!/^\d{10}$/.test(accountNumber ?? "") || !bankCode) {
      setResolving(false);
      return;
    }
    // Cancels the old request if the user changes the input
    const controller = new AbortController();
    setResolving(true);
    fetch(
      `/api/resolve-account?account_number=${accountNumber}&bank_code=${encodeURIComponent(bankCode)}`,
      { signal: controller.signal }
    )
      .then(async (r) => {
        const d = await r.json();
        if (r.ok && d.account_name) setResolvedAccountName(d.account_name);
        else setResolveError(d.error || "Could not verify this account.");
        setResolving(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setResolveError("Could not verify this account.");
        setResolving(false);
      });
    return () => controller.abort();
  }, [accountNumber, bankCode]);

  const onSubmit = async (kycData: KYCFormData) => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/kyc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(kycData),
      });

      const result = await res.json();
      if (!res.ok) {
        toast.error(result.error || "Failed to save details");
        return;
      }

      toast.success("Verification submitted! We'll review within 24 hours.");
      router.push("/dashboard/profile");
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface">
      <nav className="sticky top-0 z-40 bg-white border-b border-border">
        <div className="max-w-lg mx-auto px-4 h-14 flex items-center gap-3">
          <Link href="/dashboard" className="text-text-muted hover:text-text">
            <ArrowLeft size={20} />
          </Link>
          <h1 className="font-semibold text-text flex-1">Verify your identity</h1>
        </div>
      </nav>

      <div className="max-w-lg mx-auto px-4 py-8">
        {/* Why we need this */}
        <div className="flex items-start gap-3 bg-blue-50 rounded-2xl p-4 mb-6">
          <Shield size={18} className="text-blue-500 mt-0.5 shrink-0" />
          <div>
            <div className="font-medium text-blue-800 text-sm mb-0.5">
              Required for withdrawals only
            </div>
            <p className="text-sm text-blue-700 leading-relaxed">
              Your BVN and bank account are needed to send payouts to you.
              Your BVN is encrypted with AES-256 — we never share it with anyone.
              You can still create events and collect payments without verifying.
            </p>
          </div>
        </div>

        <div className="card p-6">
          <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">

            {/* BVN */}
            <div>
              <label className="block text-sm font-medium text-text mb-1.5">
                BVN (Bank Verification Number)
              </label>
              <div className="relative">
                <input
                  {...register("bvn")}
                  type={showBVN ? "text" : "password"}
                  placeholder="11-digit BVN"
                  maxLength={11}
                  inputMode="numeric"
                  className="input-base pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowBVN(!showBVN)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted"
                >
                  {showBVN ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {errors.bvn && (
                <p className="text-red-500 text-xs mt-1">{errors.bvn.message}</p>
              )}
              <p className="text-xs text-text-muted mt-1">Dial *565*0# to find your BVN</p>
            </div>

            {/* Bank */}
            <div>
              <label className="block text-sm font-medium text-text mb-1.5">Bank</label>
              <select {...register("bank_code")} className="input-base bg-white appearance-none">
                <option value="">Select your bank</option>
                {banks.map((b) => (
                  <option key={b.code} value={b.code}>{b.name}</option>
                ))}
              </select>
              {errors.bank_code && (
                <p className="text-red-500 text-xs mt-1">{errors.bank_code.message}</p>
              )}
            </div>

            {/* Account number */}
            <div>
              <label className="block text-sm font-medium text-text mb-1.5">
                Account number
              </label>
              <input
                {...register("bank_account_number")}
                type="text"
                placeholder="10-digit account number"
                maxLength={10}
                inputMode="numeric"
                className="input-base"
              />
              {errors.bank_account_number && (
                <p className="text-red-500 text-xs mt-1">{errors.bank_account_number.message}</p>
              )}
              {resolving && (
                <p className="text-xs text-text-muted mt-1 animate-pulse">Verifying account…</p>
              )}
              {resolveError && (
                <p className="text-red-500 text-xs mt-1">{resolveError}</p>
              )}
              {resolvedAccountName && (
                <div className="flex items-center gap-2 mt-1.5 text-sm text-brand-green">
                  <CheckCircle size={14} />
                  <span className="font-medium">{resolvedAccountName}</span>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={isLoading || resolving}
              className="btn-primary flex items-center justify-center gap-2 mt-2"
            >
              {isLoading ? (
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>Submit for verification <ArrowRight size={18} /></>
              )}
            </button>
          </form>
        </div>

        <p className="text-xs text-text-muted text-center mt-4">
          Verification usually takes under 24 hours. You&apos;ll receive an email once approved.
        </p>
      </div>
    </div>
  );
}