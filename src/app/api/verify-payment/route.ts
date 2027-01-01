// GET /api/verify-payment?reference=
// Polled after the Paystack redirect. Fallback if the webhook has not fired.

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { verifyTransaction } from "@/lib/paystack";
import { confirmPayment } from "@/lib/confirm-payment";
import { rateLimit, getClientIP } from "@/lib/rate-limit";

export async function GET(request: NextRequest) {
  const reference = new URL(request.url).searchParams.get("reference")?.trim();

  if (!reference || !/^[A-Z0-9-]+$/.test(reference) || reference.length > 60) {
    return NextResponse.json({ error: "Invalid reference" }, { status: 400 });
  }

  const { allowed } = rateLimit(`verify-payment:${getClientIP(request)}`, 30, 60 * 1000);
  if (!allowed) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

  const admin = createAdminClient();
  const { data: order } = await admin
    .from("orders")
    .select("id, status, event_id, amount_paid")
    .or(`paystack_reference.eq.${reference},previous_references.cs.{${reference}}`)
    .maybeSingle();

  if (!order) return NextResponse.json({ status: "not_found" }, { status: 404 });

  const success = NextResponse.json({ status: "success", order_id: order.id });
  if (["paid", "confirmed", "dispatched", "delivered"].includes(order.status)) return success;
  if (order.status !== "pending") return NextResponse.json({ status: "failed" });

  try {
    const { data: tx } = await verifyTransaction(reference);
    if (tx.status !== "success") return NextResponse.json({ status: "pending" });

    await confirmPayment(reference, tx.amount);

    const { data: fresh } = await admin.from("orders").select("status").eq("id", order.id).single();
    return fresh?.status === "paid" ? success : NextResponse.json({ status: "pending" });
  } catch (err) {
    console.error("[verify-payment]", err instanceof Error ? err.message : "Unknown error");
    return NextResponse.json({ status: "pending" });
  }
}
