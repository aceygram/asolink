// GET /api/cron/auto-release (daily)
// Releases orders dispatched 14+ days ago. Undispatched orders are only reported.
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { sendAdminAlert } from "@/lib/termii";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

  const { data: orders, error } = await admin.from("orders").select("id")
    .eq("status", "dispatched").lte("dispatched_at", daysAgo(14));
  if (error) return NextResponse.json({ error: "DB error" }, { status: 500 });

  let released = 0;
  let failed = 0;
  for (const { id } of orders ?? []) {
    const { data, error: rpcError } = await admin.rpc("release_order", {
      p_order_id: id, p_from: ["dispatched"],
    });
    if (rpcError) {
      failed++;
      console.error("[auto-release]", id, rpcError.message);
    } else if (data) released++;
  }

  // Never dispatched 21 days after the deadline: a person must decide
  const { count: stuck } = await admin.from("orders")
    .select("id, events!inner(deadline)", { count: "exact", head: true })
    .in("status", ["paid", "confirmed"])
    .lte("events.deadline", daysAgo(21));

  if (released || failed || stuck) {
    await sendAdminAlert({
      message: `Auto-release: ${released} released, ${failed} failed, ${stuck ?? 0} never dispatched.`,
    }).catch(console.error);
  }
  return NextResponse.json({ released, failed, needs_review: stuck ?? 0 });
}
