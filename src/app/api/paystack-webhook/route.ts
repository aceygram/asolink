// ============================================================
// POST /api/paystack-webhook
// Public endpoint (no auth). Processes Paystack events.
//
// SECURITY:
// • Verify HMAC-SHA512 signature before processing ANYTHING.
// • Idempotency: check reference before processing twice.
// • Always return 200 to Paystack to prevent retries on our errors.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { verifyPaystackSignature, calculatePlatformFee } from "@/lib/paystack";
import {
  notifyGuestPaymentConfirmed,
  notifyHostNewOrder,
  notifyHostPayoutSent,
} from "@/lib/termii";
import { koboToNaira } from "@/utils/formatters";

export async function POST(request: NextRequest) {
  // ── Read raw body (needed for signature verification) ──
  const rawBody = await request.text();
  const signature = request.headers.get("x-paystack-signature") ?? "";

  // ── Verify webhook signature FIRST ───────────────────
  // If verification fails, return 400 (not 200) to prevent processing
  // forged webhooks from attacker servers.
  let isValid: boolean;
  try {
    isValid = verifyPaystackSignature(rawBody, signature);
  } catch {
    return NextResponse.json({ error: "Configuration error" }, { status: 500 });
  }

  if (!isValid) {
    console.warn("[webhook] Invalid Paystack signature – possible forgery attempt");
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  // ── Parse verified payload ────────────────────────────
  let event: { event: string; data: Record<string, unknown> };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const admin = createAdminClient();

  // ── Route by event type ───────────────────────────────
  switch (event.event) {
    case "charge.success":
      await handleChargeSuccess(event.data, admin);
      break;
    case "transfer.success":
      await handleTransferSuccess(event.data, admin);
      break;
    case "transfer.failed":
    case "transfer.reversed":
      await handleTransferFailed(event.data, admin);
      break;
    default:
      // Ignore unhandled events but return 200 so Paystack stops retrying
      break;
  }

  // Always return 200 to Paystack (even if our processing had issues)
  return NextResponse.json({ received: true });
}

// ── Handle successful payment ─────────────────────────────
async function handleChargeSuccess(
  data: Record<string, unknown>,
  admin: ReturnType<typeof createAdminClient>
) {
  const reference = data.reference as string;
  const amountKobo = data.amount as number;
  const metadata = (data.metadata as Record<string, string>) ?? {};

  if (!reference) return;

  // ── Idempotency: check if already processed ───────────
  const { data: existing } = await admin
    .from("orders")
    .select("id, status, event_id")
    .eq("paystack_reference", reference)
    .single();

  if (!existing) {
    console.warn(`[webhook] No order found for reference: ${reference}`);
    return;
  }

  if (existing.status !== "pending") {
    // Already processed – safe to ignore
    return;
  }

  // ── Update order to paid ──────────────────────────────
  await admin
    .from("orders")
    .update({ status: "paid", amount_paid: amountKobo })
    .eq("id", existing.id);

  // ── Fetch event & host details for notifications ──────
  const { data: eventData } = await admin
    .from("events")
    .select("id, title, slug, pickup_address, deadline, host_id, price_per_unit")
    .eq("id", existing.event_id)
    .single();

  if (!eventData) return;

  const { data: hostData } = await admin
    .from("hosts")
    .select("id, full_name, phone, subscription_tier")
    .eq("id", eventData.host_id)
    .single();

  // ── Record payment_in transaction ─────────────────────
  const feeKobo = calculatePlatformFee(
    amountKobo,
    (hostData?.subscription_tier as "free" | "premium" | "pro") ?? "free"
  );

  await admin.from("transactions").insert([
    {
      order_id: existing.id,
      host_id: eventData.host_id,
      type: "payment_in",
      amount: amountKobo,
      paystack_reference: reference,
      status: "success",
    },
    {
      order_id: existing.id,
      host_id: eventData.host_id,
      type: "fee",
      amount: feeKobo,
      paystack_reference: `FEE-${reference}`,
      status: "success",
    },
  ]);

  // ── Update host total earnings ────────────────────────
  const netAmount = amountKobo - feeKobo;
  await admin.rpc("increment_host_earnings", {
    host_id: eventData.host_id,
    amount: netAmount,
  });

  // ── Get total collected for this event ────────────────
  const { data: totals } = await admin
    .from("transactions")
    .select("amount")
    .eq("host_id", eventData.host_id)
    .eq("type", "payment_in")
    .eq("status", "success");

  const totalCollectedKobo = (totals ?? []).reduce((sum: number, t: { amount: number }) => sum + t.amount, 0);

  // ── Send notifications (non-blocking) ─────────────────
  // Guest notification
  if (metadata.guest_name && metadata.guest_phone) {
    notifyGuestPaymentConfirmed({
      phone: metadata.guest_phone,
      name: metadata.guest_name,
      amount: koboToNaira(amountKobo),
      eventTitle: eventData.title,
      size: metadata.size ?? "N/A",
      orderId: existing.id,
      deadline: eventData.deadline,
      pickupAddress: eventData.pickup_address,
    }).catch((e) => console.error("[webhook] Guest notify error:", e));
  }

  // Host notification
  if (hostData?.phone) {
    notifyHostNewOrder({
      hostPhone: hostData.phone,
      guestName: metadata.guest_name ?? "Guest",
      amount: koboToNaira(amountKobo),
      size: metadata.size ?? "N/A",
      totalCollected: koboToNaira(totalCollectedKobo),
    }).catch((e) => console.error("[webhook] Host notify error:", e));
  }
}

// ── Handle successful transfer/payout ────────────────────
async function handleTransferSuccess(
  data: Record<string, unknown>,
  admin: ReturnType<typeof createAdminClient>
) {
  const reference = data.transfer_code as string;
  if (!reference) return;

  await admin
    .from("transactions")
    .update({ status: "success" })
    .eq("paystack_reference", reference)
    .eq("type", "payout_out");

  // Notify host
  const { data: txn } = await admin
    .from("transactions")
    .select("amount, host_id")
    .eq("paystack_reference", reference)
    .single();

  if (txn) {
    const { data: host } = await admin
      .from("hosts")
      .select("phone, total_earnings")
      .eq("id", txn.host_id)
      .single();

    if (host?.phone) {
      notifyHostPayoutSent({
        phone: host.phone,
        amount: koboToNaira(txn.amount),
        bankName: "your bank",
        reference,
        balance: koboToNaira(host.total_earnings),
      }).catch(console.error);
    }
  }
}

// ── Handle failed/reversed transfer ──────────────────────
async function handleTransferFailed(
  data: Record<string, unknown>,
  admin: ReturnType<typeof createAdminClient>
) {
  const reference = data.transfer_code as string;
  if (!reference) return;

  await admin
    .from("transactions")
    .update({ status: "failed" })
    .eq("paystack_reference", reference);
}
