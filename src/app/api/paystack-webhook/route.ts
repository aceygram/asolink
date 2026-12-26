import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { verifyPaystackSignature } from "@/lib/paystack";
import { confirmPayment } from "@/lib/confirm-payment";
import { emailHostPayoutSent } from "@/lib/email";
import { koboToNaira } from "@/utils/formatters";

export async function POST(request: NextRequest) {
  try {
    const raw = await request.text();
    if (!verifyPaystackSignature(raw, request.headers.get("x-paystack-signature") ?? "")) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
    }
    const { event, data } = JSON.parse(raw);

    if (event === "charge.success") {
      await confirmPayment(data.reference, data.amount);
    } else if (event === "transfer.success") {
      await payoutSucceeded(data.reference);
    } else if (event === "transfer.failed" || event === "transfer.reversed") {
      // Gives the money back to the host's balance
      const { error } = await createAdminClient().rpc("fail_payout", { p_reference: data.reference });
      if (error) throw new Error(error.message);
    }
    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("[webhook]", err instanceof Error ? err.message : err);
    // A 500 makes Paystack send the event again
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

async function payoutSucceeded(reference: string) {
  if (!reference) return;
  const admin = createAdminClient();
  // Only the first delivery changes a row, so only one email is sent
  const { data: txn, error } = await admin.from("transactions")
    .update({ status: "success" })
    .eq("paystack_reference", reference).eq("type", "payout_out").neq("status", "success")
    .select("amount, host_id").maybeSingle();
  if (error) throw new Error(error.message);
  if (!txn) return;

  const { data: host } = await admin.from("hosts")
    .select("full_name, bank_name, bank_account_number, total_earnings")
    .eq("id", txn.host_id).single();
  const { data: auth } = await admin.auth.admin.getUserById(txn.host_id);
  if (!auth?.user?.email) return;

  await emailHostPayoutSent({
    to: auth.user.email,
    hostName: host?.full_name ?? "Host",
    amountNaira: koboToNaira(txn.amount),
    bankName: host?.bank_name ?? "your bank",
    accountNumber: host?.bank_account_number ?? "****",
    reference,
    newBalanceNaira: koboToNaira(host?.total_earnings ?? 0),
  });
}
