"use client";

// Shown on dashboard until all steps complete OR host dismisses it.
// Dismissal is stored in localStorage so it persists across sessions.
// KYC step links to /dashboard/verify — never forces it at signup.

import { useState, useEffect } from "react";
import Link from "next/link";
import { CheckCircle, Circle, ChevronRight, X } from "lucide-react";

interface Props {
  verificationStatus: string;
  hasEvents: boolean;
  hasOrders: boolean;
}

const DISMISSED_KEY = "asolink-checklist-dismissed";

export default function OnboardingChecklist({ verificationStatus, hasEvents, hasOrders }: Props) {
  const [dismissed, setDismissed] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Read localStorage only on client — avoids SSR mismatch
  useEffect(() => {
    setMounted(true);
    try {
      setDismissed(localStorage.getItem(DISMISSED_KEY) === "true");
    } catch { /* localStorage unavailable in some contexts */ }
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(DISMISSED_KEY, "true"); } catch { /* ignore */ }
  };

  const steps = [
    {
      id: "account",
      label: "Create your account",
      description: "You're signed up and ready to go.",
      done: true,
      href: "/dashboard",
      cta: "Done",
    },
    {
      id: "event",
      label: hasEvents ? "First event created ✓" : "Create your first event",
      description: hasEvents
        ? "Your event is live. Share the link with your guests."
        : "Upload your fabric photo, set a price and share with guests.",
      done: hasEvents,
      href: "/create-event",
      cta: "Create event →",
    },
    {
      id: "payment",
      label: hasOrders ? "First payment collected ✓" : "Collect your first payment",
      description: hasOrders
        ? "You received your first order. Keep sharing!"
        : "Share your event link and wait for guests to pay.",
      done: hasOrders,
      href: hasEvents ? "/dashboard" : "/create-event",
      cta: "View dashboard →",
    },
    {
      id: "kyc",
      label: verificationStatus === "verified" ? "Identity verified ✓" : "Verify identity to withdraw",
      description: verificationStatus === "verified"
        ? "You can withdraw your earnings to your bank account."
        : "Add your BVN and bank account when you're ready to withdraw.",
      done: verificationStatus === "verified",
      // KYC now lives at /dashboard/verify — never at /onboarding
      href: "/dashboard/verify",
      cta: verificationStatus === "pending"
        ? "Pending approval…"
        : verificationStatus === "rejected"
        ? "Fix details →"
        : "Verify now →",
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const allDone = completedCount === steps.length;

  // Don't render until mounted (avoids localStorage flash)
  if (!mounted) return null;
  // Hide if dismissed or fully complete
  if (dismissed || allDone) return null;

  const progressPct = Math.round((completedCount / steps.length) * 100);

  return (
    <div className="card overflow-hidden border-brand-green/20 mb-6">
      {/* Header */}
      <div className="px-5 py-4 border-b border-border flex items-center gap-3">
        <div className="flex-1">
          <h3 className="font-semibold text-text text-sm">
            Getting started — {completedCount}/{steps.length} complete
          </h3>
          <div className="mt-2 h-1.5 bg-surface-2 rounded-full overflow-hidden">
            <div
              className="h-1.5 bg-brand-green rounded-full transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
        {/* Dismiss button — hides checklist permanently for this host */}
        <button
          onClick={handleDismiss}
          title="Dismiss checklist"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-text-muted hover:text-text hover:bg-surface-2 transition-all shrink-0"
        >
          <X size={14} />
        </button>
      </div>

      {/* Steps */}
      <div className="divide-y divide-border">
        {steps.map((step) => (
          <div
            key={step.id}
            className={`px-5 py-4 flex items-start gap-3 ${step.done ? "opacity-60" : ""}`}
          >
            <div className="mt-0.5 shrink-0">
              {step.done
                ? <CheckCircle size={18} className="text-brand-green" />
                : <Circle size={18} className="text-border" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className={`text-sm font-medium ${step.done ? "line-through text-text-muted" : "text-text"}`}>
                {step.label}
              </div>
              <div className="text-xs text-text-muted mt-0.5 leading-relaxed">
                {step.description}
              </div>
            </div>
            {!step.done && step.id !== "payment" && (
              <Link
                href={step.href}
                className="shrink-0 flex items-center gap-1 text-xs font-medium text-brand-green hover:underline"
              >
                {step.cta} <ChevronRight size={12} />
              </Link>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}