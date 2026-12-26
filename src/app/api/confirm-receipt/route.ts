// POST /api/confirm-receipt: guest enters the emailed code, escrow is released
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { emailHostFundsReleased } from "@/lib/email";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import { koboToNaira } from "@/utils/formatters";
import crypto from "crypto";
import { z } from "zod";

const schema = z.object({ order_id: z.string().uuid(), otp: z.string().regex(/^\d{6}$/) });
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: NextRequest) {
  try {
    const { allowed } = rateLimit(`confirm-receipt:${getClientIP(request)}`, 10, 60 * 60 * 1000);
    if (!allowed) return fail("Too many attempts", 429);

    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail("Enter the 6-digit code", 422);
    const { order_id, otp } = parsed.data;
    const admin = createAdminClient();

    const { data: record } = await admin.from("otps")
      .select("id, otp_hash, expires_at")
      .eq("order_id", order_id).eq("used", false)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!record || new Date(record.expires_at) < new Date()) {
      return fail("Invalid or expired code. Request a new one.", 400);
    }

    const { data: canTry, error: tryError } = await admin.rpc("use_otp_attempt", { p_id: record.id });
    if (tryError) return fail("Please try again later.", 503);
    if (!canTry) return fail("Too many wrong codes. Request a new one.", 429);

    const expected = Buffer.from(record.otp_hash, "hex");
    const actual = crypto.createHash("sha256").update(otp).digest();
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      return fail("Invalid code", 400);
    }

    // Marks delivered and releases the money in one step, only once
    const { data: released, error } = await admin.rpc("release_order", {
      p_order_id: order_id, p_from: ["dispatched"],
    });
    if (error) {
      console.error("[confirm-receipt]", error.message);
      return fail("Could not confirm receipt. Please try again.", 500);
    }
    await admin.from("otps").update({ used: true }).eq("id", record.id);
    if (!released) return fail("This order cannot be confirmed at this stage", 409);

    // Email the host. A failure here must not undo the confirmation
    try {
      const { data: order } = await admin.from("orders")
        .select("event_id, amount_paid, guest_name").eq("id", order_id).single();
      const { data: event } = await admin.from("events")
        .select("host_id, title").eq("id", order!.event_id).single();
      const { data: host } = await admin.from("hosts")
        .select("full_name, total_earnings").eq("id", event!.host_id).single();
      const { data: fee } = await admin.from("transactions")
        .select("amount").eq("order_id", order_id).eq("type", "fee").limit(1).single();
      const { data: auth } = await admin.auth.admin.getUserById(event!.host_id);

      if (auth?.user?.email) {
        await emailHostFundsReleased({
          to: auth.user.email,
          hostName: host?.full_name ?? "Host",
          guestName: order!.guest_name,
          eventTitle: event!.title,
          amountNaira: koboToNaira(order!.amount_paid - fee!.amount),
          newWithdrawableNaira: koboToNaira(host?.total_earnings ?? 0),
        });
      }
    } catch (err) {
      console.error("[confirm-receipt] Host email failed:", err instanceof Error ? err.message : err);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[confirm-receipt]", err instanceof Error ? err.message : err);
    return fail("Internal server error", 500);
  }
}