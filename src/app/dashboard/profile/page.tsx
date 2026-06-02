import { redirect } from "next/navigation";
import Link from "next/link";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { formatNaira, formatDate } from "@/utils/formatters";
import { ArrowLeft, Shield, CheckCircle, Clock, XCircle, CreditCard, Building, User } from "lucide-react";
import type { Metadata } from "next";
import AvatarUploader from "./AvatarUploader";

export const metadata: Metadata = { title: "My Profile" };

const BANK_NAMES: Record<string, string> = {
  "044": "Access Bank", "023": "Citibank", "050": "Ecobank",
  "011": "First Bank Nigeria", "214": "First City Monument Bank",
  "070": "Fidelity Bank", "058": "Guaranty Trust Bank",
  "030": "Heritage Bank", "301": "Jaiz Bank", "082": "Keystone Bank",
  "076": "Polaris Bank", "101": "Providus Bank", "221": "Stanbic IBTC",
  "068": "Standard Chartered", "232": "Sterling Bank", "100": "Suntrust Bank",
  "032": "Union Bank", "033": "United Bank for Africa", "215": "Unity Bank",
  "035": "Wema Bank", "057": "Zenith Bank", "120001": "9PSB",
  "090115": "PalmPay", "120004": "Opay",
};

const TIER = { free: "Free", premium: "Premium", pro: "Pro" };
const TIER_COLOR = {
  free: "bg-gray-100 text-gray-700",
  premium: "bg-brand-gold/10 text-brand-gold",
  pro: "bg-purple-100 text-purple-700",
};

export default async function ProfilePage() {
  const supabase = await createServerComponentClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const admin = createAdminClient();
  const { data: host } = await admin
    .from("hosts")
    .select("full_name, phone, bank_code, bank_name, bank_account_number, account_name, verification_status, subscription_tier, total_earnings, pending_earnings, avatar_url, created_at")
    .eq("id", user.id).single();

  if (!host) redirect("/onboarding");

  const { data: payouts } = await admin
    .from("transactions")
    .select("id, amount, status, paystack_reference, created_at")
    .eq("host_id", user.id).eq("type", "payout_out")
    .order("created_at", { ascending: false }).limit(10);

  // Prefer saved bank_name, fallback to lookup
  const bankName = host.bank_name || BANK_NAMES[host.bank_code] || `Bank (${host.bank_code})`;
  const vConfig = {
    verified:  { icon: CheckCircle, label: "Verified",            color: "text-green-600 bg-green-50 border-green-200" },
    pending:   { icon: Clock,        label: "Under Review",        color: "text-amber-600 bg-amber-50 border-amber-200" },
    rejected:  { icon: XCircle,      label: "Verification Failed", color: "text-red-600 bg-red-50 border-red-200" },
    // null = never submitted — treat as "not verified yet"
    unverified:{ icon: Shield,       label: "Not Verified",        color: "text-gray-500 bg-gray-100 border-gray-200" },
  };

  // verification_status is null for hosts who haven't submitted KYC yet
  const vsKey = (host.verification_status ?? "unverified") as keyof typeof vConfig;
  const vs = vConfig[vsKey] ?? vConfig.unverified;
  return (
    <div className="min-h-screen bg-surface">
      <nav className="sticky top-0 z-40 bg-white border-b border-border">
        <div className="max-w-2xl mx-auto px-4 h-14 flex items-center gap-3">
          <Link href="/dashboard" className="text-text-muted hover:text-text"><ArrowLeft size={20} /></Link>
          <h1 className="font-semibold text-text flex-1">My Profile</h1>
          {(host.verification_status === "rejected" || !host.verification_status) && (
            <Link
              href="/dashboard/verify"
              className={`text-sm px-3 py-1.5 rounded-xl border transition-colors ${
                host.verification_status === "rejected"
                  ? "text-red-600 border-red-200 hover:bg-red-50"
                  : "text-brand-green border-brand-green/30 hover:bg-brand-green/5"
              }`}
            >
              {host.verification_status === "rejected" ? "Fix details" : "Verify identity"}
            </Link>
          )}
        </div>
      </nav>

      <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        {/* Avatar + name card */}
        <div className="card p-6 flex items-center gap-4">
          <AvatarUploader
            currentUrl={host.avatar_url}
            initial={host.full_name.charAt(0).toUpperCase()}
          />
          <div className="flex-1 min-w-0">
            <div className="font-display text-xl font-bold text-text">{host.full_name}</div>
            <div className="text-sm text-text-muted truncate">{user.email}</div>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${TIER_COLOR[host.subscription_tier as keyof typeof TIER_COLOR]}`}>
                {TIER[host.subscription_tier as keyof typeof TIER]} plan
              </span>
              <span className={`flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${vs.color}`}>
                <vs.icon size={10} /> {vs.label}
              </span>
            </div>
          </div>
        </div>

        {/* Personal details */}
        <div className="card p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-text text-sm">
            <User size={15} className="text-brand-green" /> Personal Details
          </div>
          <dl className="space-y-2.5 text-sm">
            {[
              { label: "Full name", value: host.full_name },
              { label: "Phone", value: host.phone },
              { label: "Email", value: user.email ?? "—" },
              { label: "Member since", value: formatDate(host.created_at) },
            ].map(({ label, value }) => (
              <div key={label} className="flex justify-between items-start gap-4">
                <dt className="text-text-muted shrink-0">{label}</dt>
                <dd className="font-medium text-text text-right truncate max-w-[220px]">{value}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Bank account */}
        <div className="card p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-text text-sm">
            <Building size={15} className="text-brand-green" /> Bank Account
          </div>
          <dl className="space-y-2.5 text-sm">
            {[
              { label: "Bank", value: bankName },
              { label: "Account name", value: host.account_name || "—" },
              { label: "Account number", value: host.bank_account_number ? `****${host.bank_account_number.slice(-4)}` : "—" },
            ].map(({ label, value }) => (
              <div key={label} className="flex justify-between items-start gap-4">
                <dt className="text-text-muted shrink-0">{label}</dt>
                <dd className="font-medium text-text text-right">{value}</dd>
              </div>
            ))}
          </dl>
          {host.verification_status !== "verified" && (
            <Link href="/dashboard/verify"
              className="flex items-center gap-2 text-sm text-brand-green hover:underline mt-1">
              <Shield size={13} />
              {host.verification_status === "rejected"
                ? "Update bank details →"
                : host.verification_status === "pending"
                ? "Verification under review"
                : "Add bank details to withdraw →"}
            </Link>
          )}
        </div>

        {/* Earnings */}
        <div className="card p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-text text-sm">
            <CreditCard size={15} className="text-brand-green" /> Earnings
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-brand-green/5 rounded-xl p-4 text-center">
              <div className="font-display text-2xl font-bold text-brand-green">{formatNaira(host.total_earnings)}</div>
              <div className="text-xs text-text-muted mt-1">Available to withdraw</div>
            </div>
            <div className="bg-amber-50 rounded-xl p-4 text-center">
              <div className="font-display text-2xl font-bold text-amber-600">{formatNaira(host.pending_earnings ?? 0)}</div>
              <div className="text-xs text-text-muted mt-1">In escrow</div>
            </div>
          </div>
          {(host.pending_earnings ?? 0) > 0 && (
            <p className="text-xs text-text-muted bg-amber-50 rounded-xl p-3 leading-relaxed">
              Escrow funds are released once guests confirm receipt, or automatically 14 days after you mark fabric as sent.
            </p>
          )}
        </div>

        {/* Payout history */}
        <div className="card overflow-hidden">
          <div className="px-5 py-3 border-b border-border font-semibold text-text text-sm">Payout History</div>
          {!payouts || payouts.length === 0 ? (
            <div className="py-8 text-center text-sm text-text-muted">No payouts yet</div>
          ) : (
            <div className="divide-y divide-border">
              {payouts.map((p) => (
                <div key={p.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-text text-sm">{formatNaira(p.amount)}</div>
                    <div className="text-xs text-text-muted font-mono">{p.paystack_reference}</div>
                    <div className="text-xs text-text-muted">{formatDate(p.created_at)}</div>
                  </div>
                  <span className={`text-xs px-2 py-1 rounded-full font-medium shrink-0 ${
                    p.status === "success" ? "bg-green-50 text-green-700" :
                    p.status === "pending" ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-700"
                  }`}>{p.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upgrade CTA */}
        {host.subscription_tier === "free" && (
          <div className="card p-5 bg-gradient-to-br from-brand-green/5 to-brand-gold/5 border-brand-green/20">
            <div className="font-semibold text-text mb-1">Upgrade to Premium ✨</div>
            <p className="text-sm text-text-muted mb-4">
              Unlimited events, 2.5% fees, instant payouts for ₦3,000/month.
            </p>
            <button className="btn-primary w-full text-sm py-2.5 opacity-70 cursor-not-allowed" disabled>
              Coming soon
            </button>
          </div>
        )}
      </div>
    </div>
  );
}