import { NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { initiateTransfer } from "@/lib/paystack";
import crypto from "crypto";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST() {
  try {
    const supabase = await createServerComponentClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return fail("Unauthorized", 401);

    const admin = createAdminClient();
    const { data: host } = await admin.from("hosts")
      .select("paystack_recipient_code").eq("id", user.id).single();

    // Paystack transfer references use lowercase letters, digits and dashes
    const reference = `payout-${crypto.randomUUID()}`;
    const { data: amount, error } = await admin.rpc("start_payout", {
      p_host: user.id, p_reference: reference,
    });
    if (error) {
      console.error("[request-payout]", error.message);
      return fail("Could not start the payout", 500);
    }
    if (!amount || !host) return fail("You need a verified account and at least ₦5,000.", 400);

    try {
      const res = await initiateTransfer({
        source: "balance", reason: "AsoLink payout", amount,
        recipient: host.paystack_recipient_code, reference,
      });
      return NextResponse.json({
        success: true, reference, amount_kobo: amount, transfer_code: res.data.transfer_code,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      console.error("[request-payout]", reference, message);
      // A clear rejection means no money moved, so restore the balance
      if (/^Paystack error 4\d\d/.test(message)) {
        await admin.rpc("fail_payout", { p_reference: reference });
        return fail("The transfer was rejected. Your balance is unchanged.", 502);
      }
      // Unknown outcome: keep it pending so it cannot be paid twice
      return fail("Payout is being checked. Please do not retry; contact support.", 502);
    }
  } catch (err) {
    console.error("[request-payout]", err instanceof Error ? err.message : err);
    return fail("Internal server error", 500);
  }
}
