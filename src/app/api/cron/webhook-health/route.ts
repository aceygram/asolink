// GET /api/cron/webhook-health: confirms paid orders the webhook missed
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { verifyTransaction } from "@/lib/paystack";
import { confirmPayment } from "@/lib/confirm-payment";
import { sendAdminAlert } from "@/lib/termii";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ago = (minutes: number) => new Date(Date.now() - minutes * 60 * 1000).toISOString();
  const { data: orders, error } = await createAdminClient()
    .from("orders")
    .select("paystack_reference")
    .eq("status", "pending")
    .lt("created_at", ago(30))
    .gt("created_at", ago(48 * 60))
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) return NextResponse.json({ error: "DB error" }, { status: 500 });

  let failures = 0;
  for (const o of orders ?? []) {
    try {
      const { data: tx } = await verifyTransaction(o.paystack_reference);
      // Unpaid or abandoned orders stay pending; they are never marked refunded
      if (tx.status === "success") await confirmPayment(o.paystack_reference, tx.amount);
    } catch (err) {
      failures++;
      console.error("[webhook-health]", o.paystack_reference, err instanceof Error ? err.message : err);
    }
  }

  if (failures >= 3) {
    await sendAdminAlert({ message: `${failures} payment checks failed. See Vercel logs.` }).catch(console.error);
  }
  return NextResponse.json({ checked: orders?.length ?? 0, failures });
}
