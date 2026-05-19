import { redirect } from "next/navigation";
import Link from "next/link";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { formatNaira } from "@/utils/formatters";
import { ArrowLeft, TrendingUp, Users, Repeat, Star, BarChart2 } from "lucide-react";
import type { Metadata } from "next";
import RevenueChart from "./RevenueChart";
import DashboardLayout from "@/components/DashboardLayout";

export const metadata: Metadata = { title: "Analytics" };

async function getAnalytics(userId: string) {
  const admin = createAdminClient();

  // Join via events
  const { data: events } = await admin
    .from("events")
    .select("id, title, created_at")
    .eq("host_id", userId);

  // Fetch paid orders via event IDs
  const eventIds = (events ?? []).map((e) => e.id);
  let paidOrders: Array<{ id: string; amount_paid: number; guest_phone: string; created_at: string; event_id: string }> = [];

  if (eventIds.length > 0) {
    const { data: o } = await admin
      .from("orders")
      .select("id, amount_paid, guest_phone, created_at, event_id")
      .in("event_id", eventIds)
      .in("status", ["paid", "confirmed", "dispatched", "delivered"])
      .order("created_at", { ascending: true });
    paidOrders = o ?? [];
  }

  // Revenue by day (last 30 days)
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const recentOrders = paidOrders.filter((o) => new Date(o.created_at) >= thirtyDaysAgo);

  const revenueByDay: Record<string, number> = {};
  recentOrders.forEach((o) => {
    const day = o.created_at.slice(0, 10); // YYYY-MM-DD
    revenueByDay[day] = (revenueByDay[day] ?? 0) + o.amount_paid;
  });

  // Fill missing days with 0
  const chartData: Array<{ date: string; revenue: number; label: string }> = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-NG", { day: "numeric", month: "short" });
    chartData.push({ date: key, revenue: (revenueByDay[key] ?? 0) / 100, label });
  }

  // Repeat guest rate
  const phoneCounts: Record<string, number> = {};
  paidOrders.forEach((o) => {
    phoneCounts[o.guest_phone] = (phoneCounts[o.guest_phone] ?? 0) + 1;
  });
  const totalGuests = Object.keys(phoneCounts).length;
  const repeatGuests = Object.values(phoneCounts).filter((c) => c > 1).length;
  const repeatRate = totalGuests > 0 ? Math.round((repeatGuests / totalGuests) * 100) : 0;

  // Top event by revenue
  const eventRevenue: Record<string, { title: string; revenue: number; orders: number }> = {};
  paidOrders.forEach((o) => {
    const ev = (events ?? []).find((e) => e.id === o.event_id);
    if (!ev) return;
    if (!eventRevenue[o.event_id]) {
      eventRevenue[o.event_id] = { title: ev.title, revenue: 0, orders: 0 };
    }
    eventRevenue[o.event_id].revenue += o.amount_paid;
    eventRevenue[o.event_id].orders += 1;
  });

  const topEvents = Object.values(eventRevenue)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  // Total stats
  const totalRevenue = paidOrders.reduce((s, o) => s + o.amount_paid, 0);
  const thisMonthRevenue = recentOrders.reduce((s, o) => s + o.amount_paid, 0);
  const avgOrderValue = paidOrders.length > 0
    ? Math.round(totalRevenue / paidOrders.length)
    : 0;

  return {
    chartData,
    totalRevenue,
    thisMonthRevenue,
    totalOrders: paidOrders.length,
    totalGuests,
    repeatRate,
    avgOrderValue,
    topEvents,
  };
}

export default async function AnalyticsPage() {
  const supabase = await createServerComponentClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const admin = createAdminClient();
  const { data: host } = await admin
    .from("hosts")
    .select("full_name, verification_status, subscription_tier, avatar_url")
    .eq("id", user.id).single();

  if (!host) redirect("/onboarding");

  const analytics = await getAnalytics(user.id);

  const stats = [
    {
      icon: TrendingUp,
      label: "This month",
      value: formatNaira(analytics.thisMonthRevenue),
      sub: `${formatNaira(analytics.totalRevenue)} all time`,
      color: "text-green-600 bg-green-50",
    },
    {
      icon: Users,
      label: "Total orders",
      value: String(analytics.totalOrders),
      sub: `${analytics.totalGuests} unique guests`,
      color: "text-blue-600 bg-blue-50",
    },
    {
      icon: Repeat,
      label: "Repeat rate",
      value: `${analytics.repeatRate}%`,
      sub: "Guests who ordered again",
      color: "text-purple-600 bg-purple-50",
    },
    {
      icon: Star,
      label: "Avg order value",
      value: formatNaira(analytics.avgOrderValue),
      sub: "Per paid order",
      color: "text-amber-600 bg-amber-50",
    },
  ];

  return (
    <DashboardLayout
      hostName={host.full_name}
      hostInitial={host.full_name.charAt(0).toUpperCase()}
      avatarUrl={host.avatar_url}
      verificationStatus={host.verification_status}
    >
      <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        <div className="flex items-center gap-3">
          <Link href="/dashboard" className="text-text-muted hover:text-text">
            <ArrowLeft size={20} />
          </Link>
          <h1 className="font-display text-2xl font-bold text-text">Analytics</h1>
        </div>

        {/* Stat cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map(({ icon: Icon, label, value, sub, color }) => (
            <div key={label} className="card p-5">
              <div className={`w-10 h-10 rounded-xl ${color} flex items-center justify-center mb-4`}>
                <Icon size={18} />
              </div>
              <div className="text-2xl font-bold text-text font-display">{value}</div>
              <div className="text-sm text-text-muted mt-0.5">{label}</div>
              {sub && <div className="text-xs text-text-muted/70 mt-1">{sub}</div>}
            </div>
          ))}
        </div>

        {/* Revenue chart */}
        <div className="card p-5">
          <h2 className="font-semibold text-text mb-1">Revenue — last 30 days</h2>
          <p className="text-xs text-text-muted mb-4">Daily revenue in Naira</p>
          <RevenueChart data={analytics.chartData} />
        </div>

        {/* Top events */}
        {analytics.topEvents.length > 0 && (
          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-border">
              <h2 className="font-semibold text-text text-sm">Top Events by Revenue</h2>
            </div>
            <div className="divide-y divide-border">
              {analytics.topEvents.map((ev, i) => (
                <div key={i} className="px-5 py-3 flex items-center gap-3">
                  <div className="w-6 h-6 bg-surface-2 rounded-full flex items-center justify-center text-xs font-bold text-text-muted shrink-0">
                    {i + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-text text-sm truncate">{ev.title}</div>
                    <div className="text-xs text-text-muted">{ev.orders} orders</div>
                  </div>
                  <div className="font-semibold text-brand-green text-sm shrink-0">
                    {formatNaira(ev.revenue)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {analytics.totalOrders === 0 && (
          <div className="card p-12 text-center">
            <div className="w-16 h-16 bg-surface-2 rounded-2xl flex items-center justify-center mx-auto mb-4"><BarChart2 size={28} className="text-text-muted" /></div>
            <h3 className="font-semibold text-text mb-2">No data yet</h3>
            <p className="text-sm text-text-muted">Analytics will appear once you start collecting payments.</p>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
