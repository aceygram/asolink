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
    admin
      .from("orders")
      .select("id, amount_paid, status")
      .in("status", ["paid", "confirmed", "delivered"]),
    admin
      .from("hosts")
      .select("id, full_name, phone, bank_account_number, account_name, bank_code, created_at")
      .eq("verification_status", "pending")
      .order("created_at"),
    admin
      .from("orders")
      .select(`id, guest_name, guest_phone, amount_paid, status, created_at, events(title, slug)`)
      .eq("status", "disputed")
      .order("created_at"),
  ]);

  const totalGMV = (ordersRes.data ?? []).reduce((sum: number, o: { amount_paid: number }) => sum + o.amount_paid, 0);

  // Supabase returns joined tables as arrays; normalise events to object | null
  type RawDispute = {
    id: string; guest_name: string; guest_phone: string;
    amount_paid: number; status: string; created_at: string;
    events: { title: string; slug: string }[] | null;
  };
  const rawDisputes = (disputesRes.data ?? []) as RawDispute[];
  const disputes = rawDisputes.map((d) => ({
    ...d,
    events: Array.isArray(d.events) ? (d.events[0] ?? null) : d.events,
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
      <nav className="sticky top-0 z-40 bg-brand-green border-b border-brand-green-light">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="font-display text-xl font-bold text-white">
            AsoLink <span className="text-white/60 font-normal text-sm ml-2">Admin</span>
          </div>
          <span className="text-white/70 text-sm">{user.email}</span>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { icon: Users, label: "Total hosts", value: stats.totalHosts.toLocaleString(), color: "text-blue-600 bg-blue-50" },
            { icon: TrendingUp, label: "Total GMV", value: formatNaira(stats.totalGMV), color: "text-green-600 bg-green-50" },
            { icon: Package, label: "Total events", value: stats.totalEvents.toLocaleString(), color: "text-purple-600 bg-purple-50" },
            { icon: AlertCircle, label: "Open disputes", value: stats.disputes.length.toLocaleString(), color: "text-red-600 bg-red-50" },
          ].map(({ icon: Icon, label, value, color }) => (
            <div key={label} className="card p-5">
              <div className={`w-10 h-10 rounded-xl ${color} flex items-center justify-center mb-3`}>
                <Icon size={18} />
              </div>
              <div className="text-2xl font-bold text-text font-display">{value}</div>
              <div className="text-sm text-text-muted mt-0.5">{label}</div>
            </div>
          ))}
        </div>

        {/* KYC Queue */}
        <div className="card overflow-hidden">
          <div className="px-6 py-4 border-b border-border flex items-center justify-between">
            <h2 className="font-semibold text-text">
              Pending KYC Verifications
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
          <div className="px-6 py-4 border-b border-border">
            <h2 className="font-semibold text-text">Open Disputes</h2>
          </div>
          <AdminDisputeTable disputes={stats.disputes} />
        </div>
      </div>
    </div>
  );
}
