import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { disputeResolutionSchema } from "@/utils/validators";
import { emailGuestDisputeUpdate } from "@/lib/email";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerComponentClient();
    const { data: { user } } = await supabase.auth.getUser();
    const adminEmail = process.env.ADMIN_EMAIL;
    if (!adminEmail || !user || user.email !== adminEmail) return fail("Forbidden", 403);

    const parsed = disputeResolutionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail("Validation failed", 422);
    const { order_id, resolution } = parsed.data;

    const admin = createAdminClient();
    const { data: order } = await admin.from("orders")
      .select("guest_name, guest_email, paystack_reference").eq("id", order_id).single();
    if (!order) return fail("Order not found", 404);

    const { data: claimed, error } = resolution === "release"
      ? await admin.rpc("release_order", { p_order_id: order_id, p_from: ["disputed"] })
      : await admin.rpc("start_refund", { p_order_id: order_id });
    if (error) {
      console.error("[resolve-dispute]", error.message);
      return fail("Could not resolve the dispute", 500);
    }
    if (!claimed) return fail("This order is no longer disputed", 409);

    if (resolution === "refund") {
      const res = await fetch("https://api.paystack.co/refund", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ transaction: order.paystack_reference }),
      }).catch(() => null);

      if (!res || res.status >= 500) {
        return fail("Refund status unknown. Check Paystack before doing anything else.", 502);
      }
      if (!res.ok) {
        console.error("[resolve-dispute] Refund rejected:", await res.text());
        await admin.rpc("cancel_refund", { p_order_id: order_id });
        return fail("Paystack rejected the refund. The dispute is still open.", 502);
      }
    }

    await emailGuestDisputeUpdate({
      to: order.guest_email ?? undefined,
      guestName: order.guest_name, resolution, orderId: order_id,
    });
    return NextResponse.json({ success: true, resolution });
  } catch (err) {
    console.error("[resolve-dispute]", err instanceof Error ? err.message : err);
    return fail("Internal server error", 500);
  }
}
