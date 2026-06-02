import { redirect } from "next/navigation";
import Link from "next/link";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { formatNaira, formatDeadlineCountdown } from "@/utils/formatters";
import {
  Plus, TrendingUp, Users, Package, Wallet,
  ChevronRight, AlertCircle, Clock, CheckCircle, Shield,
} from "lucide-react";
import type { Metadata } from "next";
import PayoutButton from "./PayoutButton";
import DashboardLayout from "@/components/DashboardLayout";
import OnboardingChecklist from "@/components/OnboardingChecklist";

export const metadata: Metadata = { title: "Dashboard" };

async function getDashboardData(userId: string) {
  const admin = createAdminClient();
  const [hostRes, eventsRes] = await Promise.all([
    admin.from("hosts")
      .select("full_name, phone, verification_status, total_earnings, pending_earnings, subscription_tier, avatar_url")
      .eq("id", userId).single(),
    admin.from("events")
      .select("id, title, slug, status, deadline, price_per_unit, created_at, orders(id, status, amount_paid)")
      .eq("host_id", userId)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);
  return { host: hostRes.data, events: eventsRes.data ?? [] };
}

function StatCard({ icon: Icon, label, value, sub, color }: {
  icon: React.ElementType; label: string; value: string; sub?: string; color: string;
}) {
  return (
    <div className="card p-5">
      <div className={`w-10 h-10 rounded-xl ${color} flex items-center justify-center mb-4`}>
        <Icon size={18} />
      </div>
      <div className="text-2xl font-bold text-text font-display">{value}</div>
      <div className="text-sm text-text-muted mt-0.5">{label}</div>
      {sub && <div className="text-xs text-text-muted/70 mt-1">{sub}</div>}
    </div>
  );
}

function EventRow({ event }: {
  event: {
    id: string; title: string; slug: string; status: string;
    deadline: string; price_per_unit: number;
    orders?: Array<{ id: string; status: string; amount_paid: number }> | null;
  };
}) {
  const orders = event.orders ?? [];
  const paidOrders = orders.filter((o) => ["paid", "confirmed", "delivered", "dispatched"].includes(o.status));
  const totalCollected = paidOrders.reduce((s, o) => s + o.amount_paid, 0);
  const countdown = formatDeadlineCountdown(event.deadline);
  return (
    <Link href={`/dashboard/events/${event.id}`}
      className="flex items-center gap-4 p-4 rounded-xl hover:bg-surface-2 transition-colors group">
      <div className={`w-2 h-2 rounded-full shrink-0 ${
        event.status === "active" ? "bg-green-500" :
        event.status === "closed" ? "bg-amber-400" : "bg-gray-300"
      }`} />
      <div className="flex-1 min-w-0">
        <div className="font-medium text-text truncate">{event.title}</div>
        <div className="flex items-center gap-3 mt-0.5 text-xs text-text-muted flex-wrap">
          <span>{paidOrders.length} paid</span>
          <span>·</span>
          <span>{formatNaira(totalCollected)}</span>
          <span>·</span>
          <span className={countdown.isUrgent ? "text-amber-600 font-medium" : ""}>{countdown.text}</span>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className={`text-xs px-2 py-1 rounded-full font-medium hidden sm:block ${
          event.status === "active" ? "bg-green-50 text-green-700" :
          event.status === "closed" ? "bg-amber-50 text-amber-700" : "bg-gray-100 text-gray-600"
        }`}>{event.status}</span>
        <ChevronRight size={16} className="text-text-muted group-hover:text-text transition-colors" />
      </div>
    </Link>
  );
}

export default async function DashboardPage() {
  const supabase = await createServerComponentClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { host, events } = await getDashboardData(user.id);
  if (!host) redirect("/onboarding");

  type OrderRow = { id: string; status: string; amount_paid: number };
  type EventRow = typeof events[0];
  const allOrders = events.flatMap((e: EventRow) => (e.orders ?? []) as OrderRow[]);
  const paidOrders = allOrders.filter((o: OrderRow) => ["paid","confirmed","delivered","dispatched"].includes(o.status));
  const totalCollected = paidOrders.reduce((s: number, o: OrderRow) => s + o.amount_paid, 0);
  const activeEvents = events.filter((e: EventRow) => e.status === "active").length;
  const MINIMUM_PAYOUT_KOBO = 500_000;

  // Payout just needs sufficient balance — KYC check enforced in /api/request-payout
  const canPayout = host.total_earnings >= MINIMUM_PAYOUT_KOBO && host.verification_status === "verified";

  // Show KYC nudge when host has earnings but hasn't verified or submitted for review.
  // null  = never submitted — show nudge
  // "pending" = submitted, awaiting admin — show amber banner above instead, not nudge
  // "verified" = done — show payout button
  // "rejected" = show red banner above — nudge not needed (fix details CTA is there)
  const needsKYCForPayout =
    host.total_earnings > 0 &&
    (host.verification_status === null || host.verification_status === undefined);

  return (
    <DashboardLayout
      hostName={host.full_name}
      hostInitial={host.full_name.charAt(0).toUpperCase()}
      avatarUrl={host.avatar_url}
      verificationStatus={host.verification_status}
    >
      <div className="max-w-6xl mx-auto px-4 py-6">

        {/* Rejected banner */}
        {host.verification_status === "rejected" && (
          <div className="mb-5 flex items-start gap-3 bg-red-50 border border-red-200 rounded-2xl p-4">
            <AlertCircle size={18} className="text-red-500 mt-0.5 shrink-0" />
            <div>
              <div className="font-medium text-red-800 text-sm">Verification failed</div>
              <div className="text-sm text-red-700 mt-0.5">
                We couldn&apos;t verify your details.{" "}
                <Link href="/dashboard/verify" className="underline font-medium">
                  Update your information
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Pending banner — only shown when host has actually submitted KYC */}
        {host.verification_status === "pending" && (
          <div className="mb-5 flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-2xl p-4">
            <Clock size={18} className="text-amber-500 mt-0.5 shrink-0" />
            <div>
              <div className="font-medium text-amber-800 text-sm">Identity verification under review</div>
              <div className="text-sm text-amber-700 mt-0.5">
                Your BVN and bank details have been submitted. We&apos;ll email you once approved (usually within 24h).
              </div>
            </div>
          </div>
        )}

        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-text">
              Hey {host.full_name.split(" ")[0]}, welcome back!
            </h1>
            <p className="text-text-muted text-sm mt-0.5">
              Here&apos;s what&apos;s happening with your events
            </p>
          </div>
          <Link href="/create-event" className="btn-primary flex items-center gap-2 whitespace-nowrap text-sm">
            <Plus size={16} /> New Event
          </Link>
        </div>

        {/* Onboarding checklist — dismissible, hides when complete */}
        <OnboardingChecklist
          verificationStatus={host.verification_status}
          hasEvents={events.length > 0}
          hasOrders={paidOrders.length > 0}
        />

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <StatCard icon={TrendingUp} label="Total collected" value={formatNaira(totalCollected)} color="text-green-600 bg-green-50" />
          <StatCard
            icon={Wallet}
            label="Available balance"
            value={formatNaira(host.total_earnings)}
            sub={
              (host.pending_earnings ?? 0) > 0
                ? `+ ${formatNaira(host.pending_earnings ?? 0)} in escrow`
                : host.total_earnings < MINIMUM_PAYOUT_KOBO && host.total_earnings > 0
                ? `Min payout: ${formatNaira(MINIMUM_PAYOUT_KOBO)}`
                : host.total_earnings >= MINIMUM_PAYOUT_KOBO
                ? "Ready to withdraw"
                : undefined
            }
            color="text-brand-green bg-brand-green/10"
          />
          <StatCard icon={Package} label="Active events" value={String(activeEvents)} color="text-purple-600 bg-purple-50" />
          <StatCard icon={Users} label="Paid orders" value={String(paidOrders.length)}
            sub={`${allOrders.length} total`} color="text-blue-600 bg-blue-50" />
        </div>

        {/* KYC nudge — host has earnings but hasn't verified */}
        {needsKYCForPayout && (
          <div className="card p-5 mb-6 flex items-center justify-between gap-4 border-amber-200 bg-amber-50">
            <div className="min-w-0">
              <div className="font-medium text-amber-800 text-sm flex items-center gap-2">
                <Shield size={15} className="shrink-0" />
                Verify your identity to withdraw
              </div>
              <div className="text-xs text-amber-700 mt-0.5">
                You have {formatNaira(host.total_earnings)} ready.
                Add your BVN and bank account to unlock withdrawals.
              </div>
            </div>
            <Link
              href="/dashboard/verify"
              className="shrink-0 text-sm font-semibold text-white bg-amber-500 hover:bg-amber-600 px-4 py-2.5 rounded-xl transition-colors whitespace-nowrap"
            >
              Verify now
            </Link>
          </div>
        )}

        {/* Payout CTA — only shown when verified + sufficient balance */}
        {canPayout && (
          <div className="card p-5 mb-6 flex items-center justify-between gap-4 border-brand-green/30 bg-brand-green/5">
            <div>
              <div className="flex items-center gap-2 font-medium text-brand-green">
                <CheckCircle size={16} />
                {formatNaira(host.total_earnings)} ready to withdraw
              </div>
              <div className="text-sm text-text-muted mt-0.5">Sent to your bank within 24h.</div>
            </div>
            <PayoutButton balance={host.total_earnings} />
          </div>
        )}

        {/* Events */}
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <h2 className="font-semibold text-text">Your Events</h2>
            <Link href="/create-event" className="text-sm text-brand-green hover:underline flex items-center gap-1">
              <Plus size={13} /> New
            </Link>
          </div>
          {events.length === 0 ? (
            <div className="py-14 text-center px-6">
              <div className="w-16 h-16 bg-surface-2 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <Package size={28} className="text-text-muted" />
              </div>
              <h3 className="font-semibold text-text mb-2">No events yet</h3>
              <p className="text-sm text-text-muted mb-4">
                Create your first event to start collecting payments.
              </p>
              <Link href="/create-event" className="btn-primary inline-flex items-center gap-2 text-sm">
                <Plus size={15} /> Create event
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-border p-2">
              {events.map((event: EventRow) => (
                <EventRow key={event.id} event={event} />
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}