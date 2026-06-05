"use client";

import Link from "next/link";
import Logo from "@/components/Logo";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, Plus, User, LogOut, BarChart2 } from "lucide-react";
import { createClient } from "@/lib/supabase";
import toast from "react-hot-toast";
import { useSessionTimeout } from "@/hooks/useSessionTimeout";
import { useSignOut } from "@/hooks/useSignOut";

const { signOut, isLoading } = useSignOut();

interface Props {
  children: React.ReactNode;
  hostName: string;
  hostInitial: string;
  avatarUrl?: string | null;
  verificationStatus: string | null;
}

const NAV_ITEMS = [
  { href: "/dashboard", icon: LayoutDashboard, label: "Dashboard", exact: true },
  { href: "/create-event", icon: Plus, label: "New Event", exact: true },
  { href: "/dashboard/analytics", icon: BarChart2, label: "Analytics", exact: false },
  { href: "/dashboard/profile", icon: User, label: "Profile", exact: false },
];

export default function DashboardLayout({
  children, hostName, hostInitial, avatarUrl, verificationStatus,
}: Props) {
  useSessionTimeout(); // ← this is the only addition
  const pathname = usePathname();
  const router = useRouter();

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    toast.success("Logged out");
    router.push("/");
    router.refresh();
  };

  const isActive = (href: string, exact: boolean) =>
    exact ? pathname === href : pathname.startsWith(href);

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      {/* ── Top bar ──────────────────────────────────── */}
      <header className="sticky top-0 z-40 bg-white border-b border-border">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center gap-3">
          {/* Logo */}
          <Logo href="/" size="md" />

          {/* Desktop nav links */}
          <nav className="hidden md:flex items-center gap-1 ml-4 flex-1">
            {NAV_ITEMS.map(({ href, icon: Icon, label, exact }) => (
              <Link key={href} href={href}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-all ${
                  isActive(href, exact)
                    ? "bg-brand-green/10 text-brand-green"
                    : "text-text-muted hover:text-text hover:bg-surface-2"
                }`}>
                <Icon size={15} />
                {label}
              </Link>
            ))}
          </nav>

          {/* Right side: verification badge + avatar */}
          <div className="flex items-center gap-2 ml-auto">
            {verificationStatus === "pending" && (
              <Link href="/dashboard/verify"
                className="hidden sm:flex items-center gap-1.5 text-xs bg-amber-50 text-amber-700 border border-amber-200 px-2.5 py-1.5 rounded-xl hover:bg-amber-100 transition-colors">
                ⏳ Under review
              </Link>
            )}
            {verificationStatus === "rejected" && (
              <Link href="/dashboard/verify"
                className="hidden sm:flex items-center gap-1.5 text-xs bg-red-50 text-red-600 border border-red-200 px-2.5 py-1.5 rounded-xl hover:bg-red-100 transition-colors">
                Fix verification
              </Link>
            )}
            {/* null = never submitted — show a soft nudge, not a warning */}
            {!verificationStatus && (
              <Link href="/dashboard/verify"
                className="hidden sm:flex items-center gap-1.5 text-xs bg-surface-2 text-text-muted border border-border px-2.5 py-1.5 rounded-xl hover:bg-surface hover:text-text transition-colors">
                Verify to withdraw
              </Link>
            )}

            {/* Avatar */}
            <Link href="/dashboard/profile"
              className="w-9 h-9 rounded-full overflow-hidden flex items-center justify-center bg-brand-green/10 shrink-0 hover:ring-2 hover:ring-brand-green/30 transition-all">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarUrl} alt={hostName} className="w-full h-full object-cover" />
              ) : (
                <span className="font-bold text-brand-green text-sm">{hostInitial}</span>
              )}
            </Link>

            {/* Logout */}
            <button onClick={signOut} disabled={isLoading}
              className="hidden md:flex items-center gap-1.5 text-sm text-text-muted hover:text-text px-2 py-1.5 rounded-xl hover:bg-surface-2 transition-all">
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </header>

      {/* ── Page content ─────────────────────────────── */}
      <main className="flex-1 pb-20 md:pb-0">
        {children}
      </main>

      {/* ── Mobile bottom nav ────────────────────────── */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-border">
        <div className="flex items-center">
          {NAV_ITEMS.map(({ href, icon: Icon, label, exact }) => (
            <Link key={href} href={href}
              className={`flex-1 flex flex-col items-center gap-1 py-3 transition-all ${
                isActive(href, exact) ? "text-brand-green" : "text-text-muted"
              }`}>
              <Icon size={18} />
              <span className="text-[10px] font-medium">{label}</span>
            </Link>
          ))}
          <button onClick={signOut} disabled={isLoading}
            className="flex-1 flex flex-col items-center gap-1 py-3 text-text-muted">
            <LogOut size={18} />
            <span className="text-[10px] font-medium">Logout</span>
          </button>
        </div>
      </nav>
    </div>
  );
}