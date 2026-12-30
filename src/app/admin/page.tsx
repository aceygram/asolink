import { redirect } from "next/navigation";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { formatNaira, formatDate } from "@/utils/formatters";
import type { Metadata } from "next";
import AdminKYCQueue from "./AdminKYCQueue";
import AdminDisputeTable from "./AdminDisputeTable";
import { Users, TrendingUp, Package, AlertCircle } from "lucide-react";
import AdminLogout from "./AdminLogout";
import Logo from "@/components/Logo";
import Link from "next/link";

export const metadata: Metadata = { title: "Admin Panel" };

async function getAdminStats() {
  const admin = createAdminClient();
  const [hostsRes, eventsRes, ordersRes, pendingKYCRes, disputesRes, allHostsRes, allEventsRes] = await Promise.all([
    admin.from("hosts").select("id", { count: "exact", head: true }),
    admin.from("events").select("id", { count: "exact", head: true }),
    admin.from("orders").select("id, amount_paid, status").in("status", ["paid","confirmed","delivered","dispatched"]),
    admin.from("hosts")
      .select("id, full_name, phone, bank_account_number, account_name, bank_code, bank_name, created_at")
      .eq("verification_status", "pending").order("created_at"),
    admin.from("orders")
      .select("id, guest_name, guest_phone, amount_paid, status, created_at, event_id")
      .eq("status", "disputed").order("created_at"),
    // All hosts for the hosts table
    admin.from("hosts")
      .select("id, full_name, phone, verification_status, subscription_tier, total_earnings, created_at")
      .order("created_at", { ascending: false }).limit(50),
    // All events
    admin.from("events")
      .select("id, title, slug, status, deadline, price_per_unit, host_id, created_at")
      .order("created_at", { ascending: false }).limit(50),
  ]);

  const totalGMV = (ordersRes.data ?? []).reduce((s: number, o: { amount_paid: number }) => s + o.amount_paid, 0);

  const disputedOrders = disputesRes.data ?? [];
  const eventIds = Array.from(new Set(disputedOrders.map((d) => d.event_id)));
  const eventsMap: Record<string, { title: string; slug: string }> = {};
  if (eventIds.length > 0) {
    const { data: evts } = await admin.from("events").select("id, title, slug").in("id", eventIds);
    (evts ?? []).forEach((e) => { eventsMap[e.id] = { title: e.title, slug: e.slug }; });
  }

  return {
    totalHosts: hostsRes.count ?? 0,
    totalEvents: eventsRes.count ?? 0,
    totalGMV,
    totalOrders: ordersRes.data?.length ?? 0,
    pendingKYC: pendingKYCRes.data ?? [],
    disputes: disputedOrders.map((d) => ({ ...d, events: eventsMap[d.event_id] ?? null })),
    allHosts: allHostsRes.data ?? [],
    allEvents: allEventsRes.data ?? [],
  };
}

export default async function AdminPage() {
  const supabase = await createServerComponentClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!process.env.ADMIN_EMAIL || !user || user.email !== process.env.ADMIN_EMAIL) redirect("/dashboard");
  const stats = await getAdminStats();

  return (
    <div className="min-h-screen bg-surface">
      {/* Nav */}
      <nav className="sticky top-0 z-40 bg-brand-green">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center gap-3">
          <div className="flex items-center gap-2 flex-1">
            <Logo size="sm" href="/admin" invert />
            <span className="text-white/60 font-normal text-xs">Admin</span>
          </div>
          <span className="text-white/60 text-xs truncate max-w-[180px] hidden sm:block">{user.email}</span>
          <AdminLogout />
        </div>
      </nav>

      <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { icon: Users, label: "Total hosts", value: stats.totalHosts.toLocaleString(), color: "text-blue-600 bg-blue-50" },
            { icon: TrendingUp, label: "Total GMV", value: formatNaira(stats.totalGMV), color: "text-green-600 bg-green-50" },
            { icon: Package, label: "Events", value: stats.totalEvents.toLocaleString(), color: "text-purple-600 bg-purple-50" },
            { icon: AlertCircle, label: "Disputes", value: stats.disputes.length.toLocaleString(), color: "text-red-600 bg-red-50" },
          ].map(({ icon: Icon, label, value, color }) => (
            <div key={label} className="card p-4">
              <div className={`w-8 h-8 rounded-lg ${color} flex items-center justify-center mb-3`}><Icon size={15} /></div>
              <div className="text-xl font-bold text-text font-display">{value}</div>
              <div className="text-xs text-text-muted mt-0.5">{label}</div>
            </div>
          ))}
        </div>

        {/* KYC Queue */}
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center gap-3">
            <h2 className="font-semibold text-text text-sm flex-1">
              Pending KYC
              {stats.pendingKYC.length > 0 && (
                <span className="ml-2 bg-amber-100 text-amber-700 text-xs font-bold px-2 py-0.5 rounded-full">
                  {stats.pendingKYC.length}
                </span>
              )}
            </h2>
          </div>
          <AdminKYCQueue hosts={stats.pendingKYC} />
        </div>

        {/* Disputes */}
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-border">
            <h2 className="font-semibold text-text text-sm">Open Disputes</h2>
          </div>
          <AdminDisputeTable disputes={stats.disputes} />
        </div>

        {/* All Hosts */}
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-border">
            <h2 className="font-semibold text-text text-sm">All Hosts ({stats.totalHosts})</h2>
          </div>
          {stats.allHosts.length === 0 ? (
            <div className="py-8 text-center text-sm text-text-muted">No hosts yet</div>
          ) : (
            <div className="divide-y divide-border">
              {stats.allHosts.map((host) => (
                <div key={host.id} className="px-4 py-3 flex items-center gap-3">
                  <div className="w-9 h-9 bg-brand-green/10 rounded-full flex items-center justify-center shrink-0">
                    <span className="text-sm font-bold text-brand-green">{host.full_name.charAt(0)}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-text text-sm">{host.full_name}</div>
                    <div className="text-xs text-text-muted">{host.phone} · {formatDate(host.created_at)}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                      host.verification_status === "verified" ? "bg-green-50 text-green-700" :
                      host.verification_status === "pending" ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-700"
                    }`}>{host.verification_status}</span>
                    <span className="text-xs text-text-muted hidden sm:block">{formatNaira(host.total_earnings)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* All Events */}
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-border">
            <h2 className="font-semibold text-text text-sm">All Events ({stats.totalEvents})</h2>
          </div>
          {stats.allEvents.length === 0 ? (
            <div className="py-8 text-center text-sm text-text-muted">No events yet</div>
          ) : (
            <div className="divide-y divide-border">
              {stats.allEvents.map((event) => (
                <div key={event.id} className="px-4 py-3 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-text text-sm truncate">{event.title}</div>
                    <div className="text-xs text-text-muted mt-0.5">
                      {formatNaira(event.price_per_unit)} · Deadline {formatDate(event.deadline)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                      event.status === "active" ? "bg-green-50 text-green-700" :
                      event.status === "closed" ? "bg-amber-50 text-amber-700" : "bg-gray-100 text-gray-600"
                    }`}>{event.status}</span>
                    <Link href={`/e/${event.slug}`} target="_blank"
                      className="text-xs text-brand-green hover:underline hidden sm:block">
                      View →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
