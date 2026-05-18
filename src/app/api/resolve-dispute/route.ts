import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { disputeResolutionSchema } from "@/utils/validators";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerComponentClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || user.email !== process.env.ADMIN_EMAIL) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let body: unknown;
    try { body = await request.json(); }
    catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

    const result = disputeResolutionSchema.safeParse(body);
    if (!result.success) return NextResponse.json({ error: "Validation failed" }, { status: 422 });

    const { order_id, resolution } = result.data;
    const admin = createAdminClient();

    const { data: order } = await admin
      .from("orders")
      .select("id, amount_paid, status, event_id, guest_name, guest_phone, paystack_reference")
      .eq("id", order_id).eq("status", "disputed").single();

    if (!order) return NextResponse.json({ error: "Disputed order not found" }, { status: 404 });

    const { data: event } = await admin
      .from("events").select("host_id").eq("id", order.event_id).single();

    if (resolution === "release") {
      await admin.from("orders")
        .update({ status: "delivered", received_at: new Date().toISOString() })
        .eq("id", order_id);

      if (event) {
        // Only credit host now — funds were held during dispute
        await admin.rpc("increment_host_earnings", {
          host_id: event.host_id, amount: order.amount_paid,
        });
      }
    } else {
      await admin.from("orders").update({ status: "refunded" }).eq("id", order_id);
      await admin.from("transactions").insert({
        order_id,
        host_id: event?.host_id ?? null,
        type: "refund",
        amount: order.amount_paid,
        paystack_reference: `REFUND-${order.paystack_reference}`,
        status: "pending",
      });
    }

    // Notify guest via SMS about resolution
    const smsText = resolution === "refund"
      ? `Your AsoLink dispute for order #${order_id.slice(0,8).toUpperCase()} is resolved. Refund initiated — allow 3-5 business days.`
      : `Your AsoLink dispute for order #${order_id.slice(0,8).toUpperCase()} is closed. Funds released to host.`;

    const { sendAdminAlert } = await import("@/lib/termii");
    // Reuse sendAdminAlert but override phone — send to guest directly
    await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/internal/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-key": process.env.CRON_SECRET ?? "" },
      body: JSON.stringify({ phone: order.guest_phone, message: smsText }),
    }).catch(console.error);

    // Also alert admin that action was taken
    sendAdminAlert({ message: `Dispute ${order_id.slice(0,8)} resolved as ${resolution} by admin.` }).catch(console.error);

    return NextResponse.json({ success: true, resolution });
  } catch (err) {
    console.error("[resolve-dispute]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
