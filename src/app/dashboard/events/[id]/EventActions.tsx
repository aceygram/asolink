"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Download, X } from "lucide-react";

interface Props { eventId: string; eventStatus: string; showExport?: boolean; }

export default function EventActions({ eventId, eventStatus, showExport = true }: Props) {
  const [exporting, setExporting] = useState(false);
  const [closing, setClosing] = useState(false);
  const router = useRouter();

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await fetch(`/api/export-orders?event_id=${eventId}`);
      if (!res.ok) {
        const d = await res.json();
        toast.error(d.error || "Export failed");
        return;
      }
      // Trigger download
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const filename = res.headers.get("Content-Disposition")?.match(/filename="(.+)"/)?.[1] ?? "orders.csv";
      a.href = url; a.download = filename; a.click();
      URL.revokeObjectURL(url);
      toast.success("Orders exported!");
    } catch { toast.error("Export failed"); }
    finally { setExporting(false); }
  };

  const handleClose = async () => {
    if (!confirm("Close this event? Guests won't be able to pay. You can reopen it later.")) return;
    setClosing(true);
    try {
      const res = await fetch("/api/update-event", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_id: eventId, action: "close" }),
      });
      const d = await res.json();
      if (!res.ok) { toast.error(d.error || "Failed"); return; }
      toast.success("Event closed.");
      router.refresh();
    } catch { toast.error("Something went wrong"); }
    finally { setClosing(false); }
  };

  return (
    <div className="flex items-center gap-2">
      {showExport && <button onClick={handleExport} disabled={exporting}
        className="flex items-center gap-1.5 text-xs border border-border px-3 py-1.5 rounded-xl hover:bg-surface-2 text-text-muted hover:text-text transition-all disabled:opacity-50">
        {exporting
          ? <span className="w-3 h-3 border border-current/30 border-t-current rounded-full animate-spin" />
          : <Download size={13} />}
        Export CSV
      </button>}
      {eventStatus === "active" && (
        <button onClick={handleClose} disabled={closing}
          className="flex items-center gap-1.5 text-xs border border-red-200 px-3 py-1.5 rounded-xl text-red-600 hover:bg-red-50 transition-all disabled:opacity-50">
          <X size={13} /> Close
        </button>
      )}
    </div>
  );
}
