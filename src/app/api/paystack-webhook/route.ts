// ============================================================
// POST /api/paystack-webhook
//
// NOTIFICATION MATRIX:
//   charge.success
//     → Guest SMS  (order tracking link)         [smsGuestOrderLink]
//     → Guest email (full receipt)               [emailGuestOrderConfirmed]
//     → Host email  (new order alert)            [emailHostNewOrder]
//
//   transfer.success
//     → Host email (payout confirmation)         [emailHostPayoutSent]
//
//   transfer.failed / transfer.reversed
//     → DB updated to "failed" only
//
// IMPORTANT — Vercel serverless + notifications:
//   All notifications are collected into Promise.allSettled() and
//   awaited BEFORE returning NextResponse. Never use fire-and-forget
//   .catch() in a serverless function — the function terminates the
//   instant the response is sent, killing any in-flight TCP/TLS
//   connection mid-handshake (the ECONNRESET error).
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { verifyPaystackSignature, calculatePlatformFee } from "@/lib/paystack";
import { smsGuestOrderLink } from "@/lib/termii";
import {
  emailHostNewOrder,
  emailHostPayoutSent,
  emailGuestOrderConfirmed,
} from "@/lib/email";
import { koboToNaira } from "@/utils/formatters";

export async function POST(request: NextRequest) {
  let rawBody = "";
  try {
    rawBody = await request.text();
    const signature = request.headers.get("x-paystack-signature") ?? "";

    let isValid = false;
    try {
      isValid = verifyPaystackSignature(rawBody, signature);
    } catch (e) {
      console.error("[webhook] Signature verification crashed:", e);
      return NextResponse.json({ error: "Config error" }, { status: 500 });
    }

    if (!isValid) {
      console.warn("[webhook] Invalid Paystack signature — request rejected");
      return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
    }

    let event: { event: string; data: Record<string, unknown> };
    try {
      event = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    console.log(`[webhook] Received event: ${event.event}`);
    const admin = createAdminClient();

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
        console.log(`[webhook] Unhandled event type: ${event.event}`);
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("[webhook] Fatal error:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

// ── Auth helper ───────────────────────────────────────────
interface AdminClientWithAuth {
  auth?: {
    admin?: {
      getUserById: (id: string) => Promise<{
        data?: { user?: { email?: string | null } | null } | null;
        error?: { message: string } | null;
      }>;
    };
  };
}

async function getHostAuthEmail(
  admin: ReturnType<typeof createAdminClient>,
  hostId: string
): Promise<string | null> {
  try {
    const authAdmin = (admin as AdminClientWithAuth).auth?.admin;
    if (!authAdmin?.getUserById) {
      console.warn("[webhook] admin.auth.admin unavailable — check SUPABASE_SERVICE_ROLE_KEY");
      return null;
    }
    const { data, error } = await authAdmin.getUserById(hostId);
    if (error) {
      console.error("[webhook] getUserById error:", error.message);
      return null;
    }
    return data?.user?.email ?? null;
  } catch (e) {
    console.error("[webhook] getHostAuthEmail crashed:", e);
    return null;
  }
}

// ── charge.success ────────────────────────────────────────
async function handleChargeSuccess(
  data: Record<string, unknown>,
  admin: ReturnType<typeof createAdminClient>
) {
  const reference = data.reference as string;
  const amountKobo = data.amount as number;
  const metadata = (data.metadata as Record<string, string>) ?? {};

  if (!reference) {
    console.warn("[webhook] charge.success missing reference");
    return;
  }

  console.log(`[webhook] Processing charge.success ref=${reference}`);

  // ── Fetch order ────────────────────────────────────────
  const { data: order, error: orderErr } = await admin
    .from("orders")
    .select(
      "id, status, event_id, guest_name, guest_phone, guest_whatsapp, guest_email, size, delivery_type"
    )
    .eq("paystack_reference", reference)
    .single();

  if (orderErr) console.error("[webhook] Order fetch error:", orderErr.message);
  if (!order) {
    console.warn(`[webhook] No order found for ref=${reference}`);
    return;
  }

  // Idempotency guard
  if (order.status !== "pending") {
    console.log(`[webhook] Order ${order.id} already processed (${order.status}) — skipping`);
    return;
  }

  // ── Mark paid ──────────────────────────────────────────
  const { error: updateErr } = await admin
    .from("orders")
    .update({ status: "paid", amount_paid: amountKobo })
    .eq("id", order.id);
  if (updateErr) console.error("[webhook] Order update error:", updateErr.message);

  // ── Fetch event ────────────────────────────────────────
  const { data: rawEvent, error: eventErr } = await admin
    .from("events")
    .select("id, title, slug, pickup_address, deadline, host_id, price_per_unit")
    .eq("id", order.event_id)
    .single();

  if (eventErr || !rawEvent) {
    console.error("[webhook] Event fetch error:", eventErr?.message ?? "not found");
    return;
  }

  const event = rawEvent as typeof rawEvent & {
    pickup_address: string;
    deadline: string;
  };

  // ── Fetch host ─────────────────────────────────────────
  const { data: host } = await admin
    .from("hosts")
    .select("id, full_name, bank_name, bank_account_number, subscription_tier")
    .eq("id", event.host_id)
    .single();

  const hostEmail = await getHostAuthEmail(admin, event.host_id);

  // ── Fee + escrow ───────────────────────────────────────
  const feeKobo = calculatePlatformFee(
    amountKobo,
    (host?.subscription_tier as "free" | "premium" | "pro") ?? "free"
  );
  const netAmount = amountKobo - feeKobo;

  const { error: txnErr } = await admin.from("transactions").insert([
    {
      order_id: order.id,
      host_id: event.host_id,
      type: "payment_in",
      amount: amountKobo,
      paystack_reference: reference,
      status: "success",
    },
    {
      order_id: order.id,
      host_id: event.host_id,
      type: "fee",
      amount: feeKobo,
      paystack_reference: `FEE-${reference}`,
      status: "success",
    },
  ]);
  if (txnErr) console.error("[webhook] Transaction insert error:", txnErr.message);

  try {
    const { error: rpcErr } = await admin.rpc("add_to_pending_earnings", {
      host_id: event.host_id,
      amount: netAmount,
    });
    if (rpcErr) console.error("[webhook] RPC error:", rpcErr.message);
  } catch (e) {
    console.error("[webhook] RPC crashed:", e);
  }

  const amountNaira = koboToNaira(amountKobo);

  // ── Resolve guest email ────────────────────────────────
  // DB record is source of truth; metadata is fallback only.
  const guestEmailRaw = order.guest_email || metadata.guest_email || null;
  const guestEmail: string | null =
    typeof guestEmailRaw === "string" &&
    guestEmailRaw.includes("@") &&
    !guestEmailRaw.includes("@orders.asolink.ng")
      ? guestEmailRaw
      : null;

  // ── Send all notifications, awaited together ───────────
  //
  // WHY Promise.allSettled and not .catch() fire-and-forget:
  //   Vercel serverless functions are frozen the instant the HTTP
  //   response is sent. Any pending promise — including an in-flight
  //   TLS handshake to api.resend.com or v3.api.termii.com — is
  //   killed immediately, causing ECONNRESET errors.
  //   Promise.allSettled waits for ALL notifications to complete
  //   (or fail gracefully) before we return the response to Paystack.
  //   Paystack expects a 200 quickly; it retries on failure, so the
  //   small extra latency (< 2s) is fine.
  //
  const notifications: Promise<unknown>[] = [];

  // 1. Guest SMS — order tracking link (always, phone is required)
  if (order.guest_phone) {
    notifications.push(
      smsGuestOrderLink({
        phone: order.guest_phone,
        guestName: order.guest_name,
        eventTitle: event.title,
        orderId: order.id,
        amountNaira,
      })
    );
  }

  // 2. Guest email — full receipt (only if guest provided email)
  if (guestEmail) {
    notifications.push(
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
      })
    );
  } else {
    console.log(`[webhook] No guest email for order ${order.id} — email skipped`);
  }

  // 3. Host email — new order alert
  if (hostEmail) {
    notifications.push(
      emailHostNewOrder({
        to: hostEmail,
        hostName: host?.full_name ?? "Host",
        guestName: order.guest_name,
        size: order.size,
        amountNaira,
        eventTitle: event.title,
        eventId: event.id,
      })
    );
  } else {
    console.log(`[webhook] No host email for host ${event.host_id}`);
  }

  // Await all — log any individual failures, never throw
  const results = await Promise.allSettled(notifications);
  results.forEach((r, i) => {
    if (r.status === "rejected") {
      console.error(`[webhook] Notification ${i} failed:`, r.reason);
    }
  });

  console.log(`[webhook] charge.success done for order ${order.id}`);
}

// ── transfer.success ──────────────────────────────────────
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

  const { data: txn } = await admin
    .from("transactions")
    .select("amount, host_id")
    .eq("paystack_reference", reference)
    .single();

  if (!txn) return;

  const { data: host } = await admin
    .from("hosts")
    .select("full_name, bank_name, bank_account_number, total_earnings")
    .eq("id", txn.host_id)
    .single();

  const hostEmail = await getHostAuthEmail(admin, txn.host_id);

  if (hostEmail) {
    // Awaited directly — same reason as above, no fire-and-forget
    const result = await emailHostPayoutSent({
      to: hostEmail,
      hostName: host?.full_name ?? "Host",
      amountNaira: koboToNaira(txn.amount),
      bankName: host?.bank_name ?? "your bank",
      accountNumber: host?.bank_account_number ?? "****",
      reference,
      newBalanceNaira: koboToNaira(host?.total_earnings ?? 0),
    }).catch((err) => {
      console.error("[webhook] Host payout email error:", err);
      return { success: false };
    });
    if (!result.success) {
      console.error("[webhook] Host payout email failed silently");
    }
  }
}

// ── transfer.failed / transfer.reversed ───────────────────
async function handleTransferFailed(
  data: Record<string, unknown>,
  admin: ReturnType<typeof createAdminClient>
) {
  const reference = data.transfer_code as string;
  if (!reference) return;

  const { error } = await admin
    .from("transactions")
    .update({ status: "failed" })
    .eq("paystack_reference", reference);

  if (error) console.error("[webhook] Transfer failed update error:", error.message);
}