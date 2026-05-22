// ============================================================
// GET /api/verify-payment?reference=
// Polled by the frontend after Paystack redirect.
// If order is still pending, we also check Paystack directly
// as a fallback in case the webhook hasn't fired yet.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { rateLimit, getClientIP } from "@/lib/rate-limit";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const reference = searchParams.get("reference")?.trim();

  if (!reference || !/^[A-Z0-9-]+$/.test(reference) || reference.length > 60) {
    return NextResponse.json({ error: "Invalid reference" }, { status: 400 });
  }

  const ip = getClientIP(request);
  const { allowed } = rateLimit(`verify-payment:${ip}`, 30, 60 * 1000);
  if (!allowed) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

  const admin = createAdminClient();

  const { data: order } = await admin
    .from("orders")
    .select("id, status, event_id, amount_paid")
    .eq("paystack_reference", reference)
    .maybeSingle();

  if (!order) return NextResponse.json({ status: "not_found" }, { status: 404 });

  // Already resolved
  if (["paid", "confirmed", "delivered"].includes(order.status)) {
    return NextResponse.json({ status: "success", order_id: order.id });
  }
  if (["refunded", "disputed"].includes(order.status)) {
    return NextResponse.json({ status: "failed" });
  }

  // ── Still pending: verify directly with Paystack as webhook fallback ──
  if (order.status === "pending" && process.env.PAYSTACK_SECRET_KEY) {
    try {
      const psRes = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        {
          headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
          next: { revalidate: 0 },
        }
      );
      const psData = await psRes.json();

      if (psData.status && psData.data?.status === "success") {
        const amountPaid = psData.data.amount as number;

        // Update order to paid
        await admin
          .from("orders")
          .update({ status: "paid", amount_paid: amountPaid })
          .eq("id", order.id)
          .eq("status", "pending"); // only if still pending (idempotency)

        // Get event host for earnings
        const { data: event } = await admin
          .from("events")
          .select("host_id, title, pickup_address, deadline")
          .eq("id", order.event_id)
          .single();

        if (event) {
          // Calculate and credit net earnings (3% fee)
          const fee = Math.round(amountPaid * 0.03);
          // Funds go into escrow (pending) not withdrawable balance
        await admin.rpc("add_to_pending_earnings", {
          host_id: event.host_id,
          amount: amountPaid - fee,
        });

          // Record transactions
          await admin.from("transactions").insert([
            {
              order_id: order.id,
              host_id: event.host_id,
              type: "payment_in",
              amount: amountPaid,
              paystack_reference: reference,
              status: "success",
            },
            {
              order_id: order.id,
              host_id: event.host_id,
              type: "fee",
              amount: fee,
              paystack_reference: `FEE-${reference}`,
              status: "success",
            },
          ]);
        }

        return NextResponse.json({ status: "success", order_id: order.id });
      }
    } catch (err) {
      console.error("[verify-payment] Paystack fallback error:", err);
    }
  }

  return NextResponse.json({ status: "pending" });
}
