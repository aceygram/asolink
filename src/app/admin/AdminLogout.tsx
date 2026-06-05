"use client";

import { LogOut } from "lucide-react";
import { useSignOut } from "@/hooks/useSignOut";

export default function AdminLogout() {
  const { signOut, isLoading } = useSignOut();

  return (
    <button
      onClick={signOut}
      disabled={isLoading}
      className="flex items-center gap-1.5 text-white/80 hover:text-white text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <LogOut size={15} />
      <span className="hidden sm:block">
        {isLoading ? "Logging out…" : "Logout"}
      </span>
    </button>
  );
}