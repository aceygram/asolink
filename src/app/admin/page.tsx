import { redirect } from "next/navigation";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { formatNaira } from "@/utils/formatters";
import type { Metadata } from "next";
import AdminKYCQueue from "./AdminKYCQueue";
import AdminDisputeTable from "./AdminDisputeTable";
import { Users, TrendingUp, Package, AlertCircle } from "lucide-react";

export const metadata: Metadata = { title: "Admin Panel" };

async function getAdminStats() {
  const admin = createAdminClient();
  const [hostsRes, eventsRes, ordersRes, pendingKYCRes, disputesRes] = await Promise.all([
    admin.from("hosts").select("id", { count: "exact", head: true }),
    admin.from("events").select("id", { count: "exact", head: true }),
    admin.from("orders").select("id, amount_paid, status").in("status", ["paid", "confirmed", "delivered"]),
    admin.from("hosts")
      .select("id, full_name, phone, bank_account_number, account_name, bank_code, created_at")
      .eq("verification_status", "pending")
      .order("created_at"),
    admin.from("orders")
      .select("id, guest_name, guest_phone, amount_paid, status, created_at, event_id")
      .eq("status", "disputed")
      .order("created_at"),
  ]);

  const totalGMV = (ordersRes.data ?? []).reduce((sum: number, o: { amount_paid: number }) => sum + o.amount_paid, 0);

  // Fetch event titles for disputed orders separately
  const disputedOrders = disputesRes.data ?? [];
  const eventIds = Array.from(new Set(disputedOrders.map((d) => d.event_id)));
  const eventsMap: Record<string, { title: string; slug: string }> = {};
  if (eventIds.length > 0) {
    const { data: evts } = await admin.from("events").select("id, title, slug").in("id", eventIds);
    (evts ?? []).forEach((e) => { eventsMap[e.id] = { title: e.title, slug: e.slug }; });
  }

  const disputes = disputedOrders.map((d) => ({
    ...d,
    events: eventsMap[d.event_id] ?? null,
  }));

  return {
    totalHosts: hostsRes.count ?? 0,
    totalEvents: eventsRes.count ?? 0,
    totalGMV,
    totalOrders: ordersRes.data?.length ?? 0,
    pendingKYC: pendingKYCRes.data ?? [],
    disputes,
  };
}

export default async function AdminPage() {
  const supabase = await createServerComponentClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== process.env.ADMIN_EMAIL) redirect("/dashboard");

  const stats = await getAdminStats();

  return (
    <div className="min-h-screen bg-surface">
      {/* Nav */}
      <nav className="sticky top-0 z-40 bg-brand-green border-b border-brand-green-light">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
          <span className="font-display text-lg font-bold text-white">
            AsoLink <span className="text-white/60 font-normal text-sm">Admin</span>
          </span>
          <span className="text-white/70 text-xs truncate max-w-[180px]">{user.email}</span>
        </div>
      </nav>

      <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {/* Stats — 2-col on mobile, 4-col on desktop */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { icon: Users, label: "Total hosts", value: stats.totalHosts.toLocaleString(), color: "text-blue-600 bg-blue-50" },
            { icon: TrendingUp, label: "Total GMV", value: formatNaira(stats.totalGMV), color: "text-green-600 bg-green-50" },
            { icon: Package, label: "Events", value: stats.totalEvents.toLocaleString(), color: "text-purple-600 bg-purple-50" },
            { icon: AlertCircle, label: "Disputes", value: stats.disputes.length.toLocaleString(), color: "text-red-600 bg-red-50" },
          ].map(({ icon: Icon, label, value, color }) => (
            <div key={label} className="card p-4">
              <div className={`w-8 h-8 rounded-lg ${color} flex items-center justify-center mb-3`}>
                <Icon size={16} />
              </div>
              <div className="text-xl font-bold text-text font-display">{value}</div>
              <div className="text-xs text-text-muted mt-0.5">{label}</div>
            </div>
          ))}
        </div>

        {/* KYC Queue */}
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <h2 className="font-semibold text-text text-sm">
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
      </div>
    </div>
  );
}
