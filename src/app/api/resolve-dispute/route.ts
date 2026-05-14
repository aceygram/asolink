// ============================================================
// POST /api/resolve-dispute
// Admin only. Refund guest or release funds to host.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { disputeResolutionSchema } from "@/utils/validators";


export async function POST(request: NextRequest) {
  try {
    // Admin guard
    const supabase = await createServerComponentClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || user.email !== process.env.ADMIN_EMAIL) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let body: unknown;
    try { body = await request.json(); }
    catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

    const result = disputeResolutionSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 422 });
    }

    const { order_id, resolution } = result.data;
    const admin = createAdminClient();

    const { data: order } = await admin
      .from("orders")
      .select("id, amount_paid, status, event_id, paystack_reference")
      .eq("id", order_id)
      .eq("status", "disputed")
      .single();

    if (!order) {
      return NextResponse.json({ error: "Disputed order not found" }, { status: 404 });
    }

    if (resolution === "release") {
      // Release to host — mark as delivered
      await admin
        .from("orders")
        .update({ status: "delivered", received_at: new Date().toISOString() })
        .eq("id", order_id);

      // Get event host and increment earnings atomically via RPC
      const { data: event } = await admin
        .from("events")
        .select("host_id")
        .eq("id", order.event_id)
        .single();

      if (event) {
        await admin.rpc("increment_host_earnings", {
          host_id: event.host_id,
          amount: order.amount_paid,
        });
      }
    } else {
      // Refund guest — in a real integration this would use Paystack refund API
      await admin
        .from("orders")
        .update({ status: "refunded" })
        .eq("id", order_id);

      await admin.from("transactions").insert({
        order_id,
        type: "refund",
        amount: order.amount_paid,
        paystack_reference: `REFUND-${order.paystack_reference}`,
        status: "pending",
      });
    }

    return NextResponse.json({ success: true, resolution });
  } catch (err) {
    console.error("[resolve-dispute]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
