import { redirect } from "next/navigation";
import Link from "next/link";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { formatNaira, formatDate } from "@/utils/formatters";
import { ArrowLeft, User, Building, Shield, CheckCircle, Clock, XCircle, CreditCard } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Your Profile" };

const TIER_LABELS = { free: "Free", premium: "Premium", pro: "Pro" };
const TIER_COLORS = {
  free: "bg-gray-100 text-gray-700",
  premium: "bg-brand-gold/10 text-brand-gold",
  pro: "bg-purple-100 text-purple-700",
};

const BANK_NAMES: Record<string, string> = {
  "044": "Access Bank", "023": "Citibank", "050": "Ecobank",
  "011": "First Bank", "214": "First City Monument Bank",
  "070": "Fidelity Bank", "058": "Guaranty Trust Bank",
  "030": "Heritage Bank", "301": "Jaiz Bank", "082": "Keystone Bank",
  "076": "Polaris Bank", "101": "Providus Bank", "221": "Stanbic IBTC",
  "068": "Standard Chartered", "232": "Sterling Bank", "100": "Suntrust Bank",
  "032": "Union Bank", "033": "United Bank for Africa", "215": "Unity Bank",
  "035": "Wema Bank", "057": "Zenith Bank",
};

export default async function ProfilePage() {
  const supabase = await createServerComponentClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const admin = createAdminClient();
  const { data: host } = await admin
    .from("hosts")
    .select("full_name, phone, bank_code, bank_account_number, account_name, verification_status, subscription_tier, total_earnings, created_at")
    .eq("id", user.id)
    .single();

  if (!host) redirect("/onboarding");

  // Fetch payout history
  const { data: payouts } = await admin
    .from("transactions")
    .select("id, amount, status, paystack_reference, created_at")
    .eq("host_id", user.id)
    .eq("type", "payout_out")
    .order("created_at", { ascending: false })
    .limit(10);

  const bankName = BANK_NAMES[host.bank_code] ?? `Bank (${host.bank_code})`;

  const verificationConfig = {
    verified: { icon: CheckCircle, label: "Verified", color: "text-green-600 bg-green-50" },
    pending: { icon: Clock, label: "Verification Pending", color: "text-amber-600 bg-amber-50" },
    rejected: { icon: XCircle, label: "Verification Failed", color: "text-red-600 bg-red-50" },
  };
  const vStatus = verificationConfig[host.verification_status as keyof typeof verificationConfig];

  return (
    <div className="min-h-screen bg-surface">
      <nav className="sticky top-0 z-40 bg-white border-b border-border">
        <div className="max-w-2xl mx-auto px-4 h-14 flex items-center gap-3">
          <Link href="/dashboard" className="text-text-muted hover:text-text">
            <ArrowLeft size={20} />
          </Link>
          <h1 className="font-semibold text-text">My Profile</h1>
        </div>
      </nav>

      <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        {/* Avatar + name */}
        <div className="card p-5 flex items-center gap-4">
          <div className="w-14 h-14 bg-brand-green/10 rounded-full flex items-center justify-center shrink-0">
            <span className="font-display text-2xl font-bold text-brand-green">
              {host.full_name.charAt(0).toUpperCase()}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-display text-xl font-bold text-text">{host.full_name}</div>
            <div className="text-sm text-text-muted">{user.email}</div>
            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${TIER_COLORS[host.subscription_tier as keyof typeof TIER_COLORS]}`}>
                {TIER_LABELS[host.subscription_tier as keyof typeof TIER_LABELS]} plan
              </span>
              <span className={`flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${vStatus.color}`}>
                <vStatus.icon size={11} />
                {vStatus.label}
              </span>
            </div>
          </div>
        </div>

        {/* Personal details */}
        <div className="card p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-text">
            <User size={16} className="text-brand-green" /> Personal Details
          </div>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-text-muted">Full name</dt>
              <dd className="font-medium text-text">{host.full_name}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-muted">Phone</dt>
              <dd className="font-medium text-text">{host.phone}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-muted">Email</dt>
              <dd className="font-medium text-text truncate max-w-[180px]">{user.email}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-muted">Member since</dt>
              <dd className="font-medium text-text">{formatDate(host.created_at)}</dd>
            </div>
          </dl>
        </div>

        {/* Bank details */}
        <div className="card p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-text">
            <Building size={16} className="text-brand-green" /> Bank Account
          </div>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-text-muted">Bank</dt>
              <dd className="font-medium text-text">{bankName}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-muted">Account name</dt>
              <dd className="font-medium text-text">{host.account_name || "—"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-muted">Account number</dt>
              <dd className="font-medium text-text font-mono">
                ****{host.bank_account_number?.slice(-4)}
              </dd>
            </div>
          </dl>
          {host.verification_status === "rejected" && (
            <Link href="/onboarding" className="btn-primary text-sm py-2 flex items-center justify-center gap-2">
              <Shield size={14} /> Update bank details
            </Link>
          )}
        </div>

        {/* Earnings summary */}
        <div className="card p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-text">
            <CreditCard size={16} className="text-brand-green" /> Earnings
          </div>
          <div className="bg-brand-green/5 rounded-xl p-4 text-center">
            <div className="font-display text-3xl font-bold text-brand-green">
              {formatNaira(host.total_earnings)}
            </div>
            <div className="text-xs text-text-muted mt-1">Available balance</div>
          </div>
        </div>

        {/* Payout history */}
        <div className="card overflow-hidden">
          <div className="px-5 py-3 border-b border-border font-semibold text-text text-sm">
            Payout History
          </div>
          {!payouts || payouts.length === 0 ? (
            <div className="py-8 text-center text-sm text-text-muted">No payouts yet</div>
          ) : (
            <div className="divide-y divide-border">
              {payouts.map((p) => (
                <div key={p.id} className="px-5 py-3 flex items-center justify-between">
                  <div>
                    <div className="font-medium text-text text-sm">{formatNaira(p.amount)}</div>
                    <div className="text-xs text-text-muted">{formatDate(p.created_at)}</div>
                  </div>
                  <span className={`text-xs px-2 py-1 rounded-full font-medium ${
                    p.status === "success" ? "bg-green-50 text-green-700" :
                    p.status === "pending" ? "bg-amber-50 text-amber-700" :
                    "bg-red-50 text-red-700"
                  }`}>
                    {p.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upgrade CTA for free tier */}
        {host.subscription_tier === "free" && (
          <div className="card p-5 bg-brand-green/5 border-brand-green/20">
            <div className="font-semibold text-text mb-1">Upgrade to Premium</div>
            <p className="text-sm text-text-muted mb-4">
              Get unlimited events, 2.5% fees, and instant payouts for ₦3,000/month.
            </p>
            <button className="btn-primary w-full text-sm py-2.5" disabled>
              Coming soon
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
