import { redirect } from "next/navigation";
import Link from "next/link";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { formatNaira, formatDeadlineCountdown } from "@/utils/formatters";
import {
  Plus, TrendingUp, Users, Package, Wallet,
  ChevronRight, AlertCircle, Clock, CheckCircle,
} from "lucide-react";
import type { Metadata } from "next";
import PayoutButton from "./PayoutButton";
import LogoutButton from "./LogoutButton";

export const metadata: Metadata = { title: "Dashboard" };

async function getDashboardData(userId: string) {
  const admin = createAdminClient();

  const [hostRes, eventsRes] = await Promise.all([
    admin
      .from("hosts")
      .select("full_name, phone, verification_status, total_earnings, subscription_tier")
      .eq("id", userId)
      .single(),
    admin
      .from("events")
      .select(`
        id, title, slug, status, deadline, price_per_unit, created_at,
        orders(id, status, amount_paid)
      `)
      .eq("host_id", userId)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  return {
    host: hostRes.data,
    events: eventsRes.data ?? [],
  };
}

// ── Stat card ─────────────────────────────────────────────
function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  color,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  sub?: string;
  color: string;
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

// ── Event row ─────────────────────────────────────────────
function EventRow({ event }: { event: { id: string; title: string; slug: string; status: string; deadline: string; price_per_unit: number; orders?: Array<{ id: string; status: string; amount_paid: number }> | null } }) {
  const orders = event.orders ?? [];
  const paidOrders = orders.filter((o) => ["paid", "confirmed", "delivered"].includes(o.status));
  const totalCollected = paidOrders.reduce((sum, o) => sum + o.amount_paid, 0);
  const countdown = formatDeadlineCountdown(event.deadline);

  return (
    <Link
      href={`/dashboard/events/${event.id}`}
      className="flex items-center gap-4 p-4 rounded-xl hover:bg-surface-2 transition-colors group"
    >
      {/* Status dot */}
      <div
        className={`w-2 h-2 rounded-full shrink-0 ${
          event.status === "active" ? "bg-green-500" : event.status === "closed" ? "bg-amber-400" : "bg-gray-300"
        }`}
      />

      {/* Event info */}
      <div className="flex-1 min-w-0">
        <div className="font-medium text-text truncate">{event.title}</div>
        <div className="flex items-center gap-3 mt-0.5 text-xs text-text-muted flex-wrap">
          <span>{paidOrders.length} orders</span>
          <span>·</span>
          <span>{formatNaira(totalCollected)}</span>
          <span>·</span>
          <span className={countdown.isUrgent ? "text-amber-600 font-medium" : ""}>
            {countdown.text}
          </span>
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <span
          className={`text-xs px-2 py-1 rounded-full font-medium ${
            event.status === "active"
              ? "bg-green-50 text-green-700"
              : event.status === "closed"
              ? "bg-amber-50 text-amber-700"
              : "bg-gray-100 text-gray-600"
          }`}
        >
          {event.status.charAt(0).toUpperCase() + event.status.slice(1)}
        </span>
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

  // Compute stats
  type OrderRow = { id: string; status: string; amount_paid: number };
  type EventRow = { id: string; title: string; slug: string; status: string; deadline: string; price_per_unit: number; orders?: OrderRow[] | null };
  const typedEvents = events as EventRow[];
  const allOrders = typedEvents.flatMap((e: EventRow) => (e.orders ?? []) as OrderRow[]);
  const paidOrders = allOrders.filter((o: OrderRow) => ["paid", "confirmed", "delivered"].includes(o.status));
  const totalCollected = paidOrders.reduce((sum: number, o: OrderRow) => sum + o.amount_paid, 0);
  const activeEvents = typedEvents.filter((e: EventRow) => e.status === "active").length;

  const MINIMUM_PAYOUT_KOBO = 500_000;
  const canRequestPayout = host.total_earnings >= MINIMUM_PAYOUT_KOBO && host.verification_status === "verified";

  return (
    <div className="min-h-screen bg-surface">
      {/* ── Top Nav ─────────────────────────────────── */}
      <nav className="sticky top-0 z-40 bg-white border-b border-border">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href="/" className="font-display text-xl font-bold text-brand-green">
            Aso<span className="text-brand-gold">Link</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link href="/dashboard/profile" className="text-sm text-text-muted hover:text-text hidden sm:flex items-center gap-1.5 transition-colors">
              <span>Hi, {host.full_name.split(" ")[0]} 👋</span>
            </Link>
            <Link href="/dashboard/profile" className="sm:hidden w-8 h-8 bg-brand-green/10 rounded-full flex items-center justify-center text-brand-green font-bold text-sm">
              {host.full_name.charAt(0).toUpperCase()}
            </Link>
            <LogoutButton />
          </div>
        </div>
      </nav>

      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* ── Verification banner ──────────────────── */}
        {host.verification_status === "pending" && (
          <div className="mb-6 flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-2xl p-4">
            <Clock size={18} className="text-amber-500 mt-0.5 shrink-0" />
            <div>
              <div className="font-medium text-amber-800 text-sm">Verification in progress</div>
              <div className="text-sm text-amber-700 mt-0.5">
                Your identity is being verified. Payouts will be enabled once approved (usually within 24h).
              </div>
            </div>
          </div>
        )}
        {host.verification_status === "rejected" && (
          <div className="mb-6 flex items-start gap-3 bg-red-50 border border-red-200 rounded-2xl p-4">
            <AlertCircle size={18} className="text-red-500 mt-0.5 shrink-0" />
            <div>
              <div className="font-medium text-red-800 text-sm">Verification failed</div>
              <div className="text-sm text-red-700 mt-0.5">
                We couldn&apos;t verify your details.{" "}
                <Link href="/onboarding" className="underline">Update your information</Link>.
              </div>
            </div>
          </div>
        )}

        {/* ── Header ──────────────────────────────── */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="font-display text-2xl md:text-3xl font-bold text-text">Dashboard</h1>
            <p className="text-text-muted mt-1 text-sm">Manage your Aso-Ebi events</p>
          </div>
          <Link href="/create-event" className="btn-primary flex items-center gap-2 text-sm">
            <Plus size={18} /> New Event
          </Link>
        </div>

        {/* ── Stats grid ──────────────────────────── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <StatCard
            icon={TrendingUp}
            label="Total collected"
            value={formatNaira(totalCollected)}
            color="text-green-600 bg-green-50"
          />
          <StatCard
            icon={Wallet}
            label="Available balance"
            value={formatNaira(host.total_earnings)}
            sub={host.total_earnings < MINIMUM_PAYOUT_KOBO ? `Min payout: ${formatNaira(MINIMUM_PAYOUT_KOBO)}` : "Ready to withdraw"}
            color="text-brand-green bg-brand-green/10"
          />
          <StatCard
            icon={Package}
            label="Active events"
            value={String(activeEvents)}
            color="text-purple-600 bg-purple-50"
          />
          <StatCard
            icon={Users}
            label="Total orders"
            value={String(paidOrders.length)}
            sub={`${allOrders.length} total incl. pending`}
            color="text-blue-600 bg-blue-50"
          />
        </div>

        {/* ── Payout section ───────────────────────── */}
        {canRequestPayout && (
          <div className="card p-5 mb-8 flex items-center justify-between gap-4 border-brand-green/30 bg-brand-green/5">
            <div>
              <div className="flex items-center gap-2 font-medium text-brand-green">
                <CheckCircle size={16} />
                {formatNaira(host.total_earnings)} available for payout
              </div>
              <div className="text-sm text-text-muted mt-0.5">
                Funds will be sent to your registered bank account within 24h.
              </div>
            </div>
            <PayoutButton balance={host.total_earnings} />
          </div>
        )}

        {/* ── Events list ─────────────────────────── */}
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-border">
            <h2 className="font-semibold text-text">Your Events</h2>
            <Link href="/create-event" className="text-sm text-brand-green hover:underline flex items-center gap-1">
              <Plus size={14} /> New
            </Link>
          </div>

          {events.length === 0 ? (
            <div className="py-16 text-center px-6">
              <div className="w-16 h-16 bg-surface-2 rounded-2xl flex items-center justify-center mx-auto mb-4 text-3xl">
                🎊
              </div>
              <h3 className="font-semibold text-text mb-2">No events yet</h3>
              <p className="text-sm text-text-muted mb-4">
                Create your first event to start collecting Aso-Ebi payments.
              </p>
              <Link href="/create-event" className="btn-primary inline-flex items-center gap-2 text-sm">
                <Plus size={16} /> Create event
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {typedEvents.map((event: EventRow) => (
                <EventRow key={event.id} event={event} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
