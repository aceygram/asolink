"use client";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase";
import toast from "react-hot-toast";

export default function AdminLogout() {
  const router = useRouter();
  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    toast.success("Logged out");
    router.push("/login");
    router.refresh();
  };
  return (
    <button onClick={handleLogout}
      className="flex items-center gap-1.5 text-white/80 hover:text-white text-sm transition-colors">
      <LogOut size={15} /> <span className="hidden sm:block">Logout</span>
    </button>
  );
}
