// Shown on dashboard until all steps are complete.
// Automatically hides once host has: verified + 1 event created.

import Link from "next/link";
import { CheckCircle, Circle, ChevronRight } from "lucide-react";

interface Props {
  verificationStatus: string;
  hasEvents: boolean;
  hasOrders: boolean;
}

interface Step {
  id: string;
  label: string;
  description: string;
  done: boolean;
  href: string;
  cta: string;
}

export default function OnboardingChecklist({ verificationStatus, hasEvents, hasOrders }: Props) {
  const steps: Step[] = [
    {
      id: "account",
      label: "Create your account",
      description: "You're signed up and ready to go.",
      done: true,
      href: "/dashboard",
      cta: "Done",
    },
    {
      id: "kyc",
      label: verificationStatus === "verified" ? "Identity verified ✓" : "Verify your identity",
      description: verificationStatus === "verified"
        ? "You can now receive payouts to your bank account."
        : "Add your BVN and bank account to receive payouts.",
      done: verificationStatus === "verified",
      href: verificationStatus === "rejected" ? "/onboarding" : "/dashboard/profile",
      cta: verificationStatus === "pending" ? "Pending approval" : verificationStatus === "rejected" ? "Fix details →" : "View profile →",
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
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const allDone = completedCount === steps.length;

  // Hide checklist once everything is done
  if (allDone) return null;

  const progressPct = Math.round((completedCount / steps.length) * 100);

  return (
    <div className="card overflow-hidden border-brand-green/20 mb-6">
      {/* Header */}
      <div className="px-5 py-4 border-b border-border flex items-center justify-between">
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
              <div className="text-xs text-text-muted mt-0.5 leading-relaxed">{step.description}</div>
            </div>
            {!step.done && (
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
