import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { verifyPaystackSignature, calculatePlatformFee } from "@/lib/paystack";
import {
  notifyHostNewOrder, notifyHostPayoutSent,
  notifyGuestOrderLink,
} from "@/lib/termii";
import {
  emailHostNewOrder,
  emailGuestOrderConfirmed,
} from "@/lib/email";
import { koboToNaira } from "@/utils/formatters";

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-paystack-signature") ?? "";

  let isValid: boolean;
  try { isValid = verifyPaystackSignature(rawBody, signature); }
  catch { return NextResponse.json({ error: "Config error" }, { status: 500 }); }

  if (!isValid) {
    console.warn("[webhook] Invalid signature");
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  let event: { event: string; data: Record<string, unknown> };
  try { event = JSON.parse(rawBody); }
  catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const admin = createAdminClient();

  switch (event.event) {
    case "charge.success": await handleChargeSuccess(event.data, admin); break;
    case "transfer.success": await handleTransferSuccess(event.data, admin); break;
    case "transfer.failed":
    case "transfer.reversed": await handleTransferFailed(event.data, admin); break;
  }

  return NextResponse.json({ received: true });
}

async function handleChargeSuccess(
  data: Record<string, unknown>,
  admin: ReturnType<typeof createAdminClient>
) {
  const reference = data.reference as string;
  const amountKobo = data.amount as number;
  const metadata = (data.metadata as Record<string, string>) ?? {};
  if (!reference) return;

  const { data: order } = await admin
    .from("orders")
    .select("id, status, event_id, guest_name, guest_phone, guest_whatsapp, guest_email, size, delivery_type")
    .eq("paystack_reference", reference)
    .single();

  if (!order || order.status !== "pending") return;

  await admin.from("orders").update({ status: "paid", amount_paid: amountKobo }).eq("id", order.id);

  const { data: rawEvent } = await admin
    .from("events")
    .select("id, title, slug, pickup_address, deadline, host_id, price_per_unit")
    .eq("id", order.event_id).single();
  const event = rawEvent as typeof rawEvent & { pickup_address: string; deadline: string };

  if (!event) return;

  const { data: host } = await admin
    .from("hosts")
    .select("id, full_name, phone, subscription_tier")
    .eq("id", event.host_id).single();

  const { data: hostUser } = await admin.auth.admin.getUserById(event.host_id);

  const feeKobo = calculatePlatformFee(
    amountKobo,
    (host?.subscription_tier as "free" | "premium" | "pro") ?? "free"
  );
  const netAmount = amountKobo - feeKobo;

  await admin.from("transactions").insert([
    { order_id: order.id, host_id: event.host_id, type: "payment_in", amount: amountKobo, paystack_reference: reference, status: "success" },
    { order_id: order.id, host_id: event.host_id, type: "fee", amount: feeKobo, paystack_reference: `FEE-${reference}`, status: "success" },
  ]);

  // Funds go into ESCROW (pending_earnings) — NOT withdrawable yet.
  // They release to total_earnings only when:
  //  a) Guest confirms receipt, OR
  //  b) 14 days after host marks dispatched, OR
  //  c) 21 days after event deadline (never dispatched)
  await admin.rpc("add_to_pending_earnings", { host_id: event.host_id, amount: netAmount });

  const { data: totals } = await admin
    .from("transactions").select("amount")
    .eq("host_id", event.host_id).eq("type", "payment_in").eq("status", "success");
  const totalCollectedKobo = (totals ?? []).reduce((s: number, t: { amount: number }) => s + t.amount, 0);

  const amountNaira = koboToNaira(amountKobo);

  // SMS + WhatsApp: guest gets order link
  notifyGuestOrderLink({
    phone: order.guest_whatsapp || order.guest_phone,
    guestName: order.guest_name,
    eventTitle: event.title,
    orderId: order.id,
    amount: amountNaira,
  }).catch(console.error);

  // SMS: host gets new order alert
  if (host?.phone) {
    notifyHostNewOrder({
      hostPhone: host.phone,
      guestName: order.guest_name,
      amount: amountNaira,
      size: order.size,
      totalCollected: koboToNaira(totalCollectedKobo),
    }).catch(console.error);
  }

  // Guest email sent separately via /api/verify-payment fallback

  // Email: host new order notification
  if (hostUser?.user?.email) {
    emailHostNewOrder({
      to: hostUser.user.email,
      hostName: host?.full_name ?? "Host",
      guestName: order.guest_name,
      size: order.size,
      amountNaira,
      eventTitle: event.title,
      eventId: event.id,
    }).catch(console.error);
  }

 const guestEmail: string | null =
    // Primary: DB record (most reliable)
    (order.guest_email && order.guest_email.includes("@") && !order.guest_email.includes("@orders.asolink.ng"))
      ? order.guest_email
      // Fallback: Paystack metadata (in case of schema migration timing)
      : (metadata.guest_email && metadata.guest_email.includes("@") && !metadata.guest_email.includes("@orders.asolink.ng"))
        ? metadata.guest_email
        : null;
 
  if (guestEmail) {
    emailGuestOrderConfirmed({
      to: guestEmail,
      guestName: order.guest_name,
      eventTitle: event.title,
      size: order.size,
      amountNaira,
      orderId: order.id,
      pickupAddress: event.pickup_address,
      deadline: event.deadline,
      deliveryType: order.delivery_type,
    }).catch((err) => console.error("[webhook] Guest email failed:", err));
  } else {
    // Guest didn't provide an email — this is expected and fine.
    console.log(`[webhook] No guest email for order ${order.id} — skipping email receipt`);
  }
}

async function handleTransferSuccess(data: Record<string, unknown>, admin: ReturnType<typeof createAdminClient>) {
  const reference = data.transfer_code as string;
  if (!reference) return;
  await admin.from("transactions").update({ status: "success" }).eq("paystack_reference", reference).eq("type", "payout_out");

  const { data: txn } = await admin.from("transactions").select("amount, host_id").eq("paystack_reference", reference).single();
  if (!txn) return;

  const { data: host } = await admin.from("hosts").select("phone, total_earnings, bank_name").eq("id", txn.host_id).single();
  if (host?.phone) {
    notifyHostPayoutSent({
      phone: host.phone, amount: koboToNaira(txn.amount),
      bankName: host.bank_name ?? "your bank", reference,
      balance: koboToNaira(host.total_earnings),
    }).catch(console.error);
  }
}

async function handleTransferFailed(data: Record<string, unknown>, admin: ReturnType<typeof createAdminClient>) {
  const reference = data.transfer_code as string;
  if (!reference) return;
  await admin.from("transactions").update({ status: "failed" }).eq("paystack_reference", reference);
}
