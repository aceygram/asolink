"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle, ArrowRight, Shield, Eye, EyeOff, Info } from "lucide-react";
import toast from "react-hot-toast";
import { createClient } from "@/lib/supabase";
import {
  hostProfileSchema,
  kycSchema,
  type HostProfileFormData,
  type KYCFormData,
} from "@/utils/validators";
import Link from "next/link";

type Bank = { name: string; code: string };

// ── Step indicator ────────────────────────────────────────
function StepIndicator({ currentStep }: { currentStep: number }) {
  const steps = ["Your details", "Bank & BVN", "Verification"];
  return (
    <div className="flex items-center gap-2 mb-8">
      {steps.map((label, i) => (
        <div key={i} className="flex items-center gap-2 flex-1 last:flex-initial">
          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                i + 1 < currentStep
                  ? "bg-brand-green text-white"
                  : i + 1 === currentStep
                  ? "bg-brand-green text-white ring-4 ring-brand-green/20"
                  : "bg-surface-2 text-text-muted"
              }`}
            >
              {i + 1 < currentStep ? <CheckCircle size={14} /> : i + 1}
            </div>
            <span
              className={`text-xs font-medium hidden sm:block ${
                i + 1 === currentStep ? "text-text" : "text-text-muted"
              }`}
            >
              {label}
            </span>
          </div>
          {i < steps.length - 1 && (
            <div
              className={`h-0.5 flex-1 transition-all ${
                i + 1 < currentStep ? "bg-brand-green" : "bg-border"
              }`}
            />
          )}
        </div>
      ))}
    </div>
  );
}

// ── Step 1: Personal Details ──────────────────────────────
function Step1({ onNext }: { onNext: (data: HostProfileFormData) => void }) {
  const [defaultPhone, setDefaultPhone] = useState("");

  useEffect(() => {
    // Only runs client-side — safely prefill phone from signup metadata
    try {
      const supabase = createClient();
      supabase.auth.getUser().then(({ data: { user } }) => {
        if (user?.user_metadata?.phone) setDefaultPhone(user.user_metadata.phone);
      });
    } catch { /* env vars not available during SSR */ }
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<HostProfileFormData>({
    resolver: zodResolver(hostProfileSchema),
    values: { full_name: "", phone: defaultPhone },
  });

  return (
    <form onSubmit={handleSubmit(onNext)} className="flex flex-col gap-5">
      <div>
        <label className="block text-sm font-medium text-text mb-1.5">Full name</label>
        <input
          {...register("full_name")}
          type="text"
          placeholder="As it appears on your ID"
          autoComplete="name"
          className="input-base"
        />
        {errors.full_name && <p className="text-red-500 text-xs mt-1">{errors.full_name.message}</p>}
      </div>

      <div>
        <label className="block text-sm font-medium text-text mb-1.5">Phone number</label>
        <input
          {...register("phone")}
          type="tel"
          placeholder="08012345678"
          autoComplete="tel"
          className="input-base"
        />
        {errors.phone && <p className="text-red-500 text-xs mt-1">{errors.phone.message}</p>}
      </div>

      <button type="submit" className="btn-primary flex items-center justify-center gap-2 mt-2">
        Continue <ArrowRight size={18} />
      </button>
    </form>
  );
}

// ── Step 2: BVN & Bank Account ────────────────────────────
function Step2({
  onNext,
  isLoading,
}: {
  onNext: (data: KYCFormData) => void;
  isLoading: boolean;
}) {
  const [banks, setBanks] = useState<Bank[]>([]);
  const [showBVN, setShowBVN] = useState(false);
  const [resolvedAccountName, setResolvedAccountName] = useState("");
  const [resolving, setResolving] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<KYCFormData>({ resolver: zodResolver(kycSchema) });

  const accountNumber = watch("bank_account_number");
  const bankCode = watch("bank_code");

  // Fetch banks on mount
  useEffect(() => {
    fetch("/api/banks")
      .then((r) => r.json())
      .then((d) => setBanks(d.banks || []))
      .catch(() => {});
  }, []);

  // Auto-resolve account name
  useEffect(() => {
    if (accountNumber?.length === 10 && bankCode) {
      setResolving(true);
      setResolvedAccountName("");
      fetch(`/api/resolve-account?account_number=${accountNumber}&bank_code=${bankCode}`)
        .then((r) => r.json())
        .then((d) => {
          if (d.account_name) setResolvedAccountName(d.account_name);
        })
        .catch(() => {})
        .finally(() => setResolving(false));
    }
  }, [accountNumber, bankCode]);

  return (
    <form onSubmit={handleSubmit(onNext)} className="flex flex-col gap-5">
      {/* BVN info banner */}
      <div className="flex items-start gap-3 bg-blue-50 rounded-xl p-4">
        <Shield size={18} className="text-blue-500 mt-0.5 shrink-0" />
        <p className="text-sm text-blue-700 leading-relaxed">
          Your BVN is encrypted with AES-256 and stored securely. We only use it to verify your
          identity for payouts — we never share it with anyone.
        </p>
      </div>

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
        {errors.bvn && <p className="text-red-500 text-xs mt-1">{errors.bvn.message}</p>}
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
        {errors.bank_code && <p className="text-red-500 text-xs mt-1">{errors.bank_code.message}</p>}
      </div>

      {/* Account number */}
      <div>
        <label className="block text-sm font-medium text-text mb-1.5">Account number</label>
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
        {resolving && <p className="text-xs text-text-muted mt-1 animate-pulse">Verifying account...</p>}
        {resolvedAccountName && (
          <div className="flex items-center gap-2 mt-1.5 text-sm text-brand-green">
            <CheckCircle size={14} />
            <span className="font-medium">{resolvedAccountName}</span>
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={isLoading}
        className="btn-primary flex items-center justify-center gap-2 mt-2"
      >
        {isLoading ? (
          <span className="flex items-center gap-2">
            <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            Submitting...
          </span>
        ) : (
          <>Submit for verification <ArrowRight size={18} /></>
        )}
      </button>
    </form>
  );
}

// ── Step 3: Pending Verification ─────────────────────────
function Step3() {
  return (
    <div className="text-center py-8">
      <div className="w-20 h-20 bg-brand-green/10 rounded-full flex items-center justify-center mx-auto mb-6">
        <CheckCircle size={36} className="text-brand-green" />
      </div>
      <h2 className="font-display text-2xl font-bold text-text mb-3">
        Verification submitted!
      </h2>
      <p className="text-text-muted leading-relaxed mb-6 max-w-sm mx-auto">
        Your details are under review. This usually takes under 24 hours. 
        You&apos;ll receive an SMS once verified.
      </p>
      <div className="bg-amber-50 rounded-xl p-4 text-sm text-amber-700 mb-6">
        <Info size={16} className="inline mr-2" />
        You can create events while verification is pending, but payouts require verification.
      </div>
      <Link href="/dashboard" className="btn-primary inline-flex items-center gap-2">
        Go to dashboard <ArrowRight size={18} />
      </Link>
    </div>
  );
}

// ── Main Onboarding Page ──────────────────────────────────
export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [profileData, setProfileData] = useState<HostProfileFormData | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleStep1 = (data: HostProfileFormData) => {
    setProfileData(data);
    setStep(2);
  };

  const handleStep2 = async (kycData: KYCFormData) => {
    if (!profileData) return;
    setIsLoading(true);

    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }

      // Get the bank name from the select element for storage
      const bankSelect = document.querySelector('select[name="bank_code"]') as HTMLSelectElement;
      const bankName = bankSelect?.options[bankSelect.selectedIndex]?.text ?? "";

      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...profileData, ...kycData, bank_name: bankName }),
      });

      const result = await res.json();

      if (!res.ok) {
        toast.error(result.error || "Failed to save details");
        return;
      }

      toast.success("Details saved successfully!");
      setStep(3);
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
          <div className="mb-8">
            <h1 className="font-display text-2xl font-bold text-text">Set up your account</h1>
            <p className="text-text-muted mt-1">Complete your profile to start collecting payments</p>
          </div>

          <StepIndicator currentStep={step} />

          <div className="card p-8">
            {step === 1 && <Step1 onNext={handleStep1} />}
            {step === 2 && <Step2 onNext={handleStep2} isLoading={isLoading} />}
            {step === 3 && <Step3 />}
          </div>
        </div>
      </div>
    </div>
  );
}
