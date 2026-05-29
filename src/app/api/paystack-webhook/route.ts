// ============================================================
// POST /api/paystack-webhook
//
// NOTIFICATION MATRIX (what fires on each event):
//
//   charge.success
//     → Guest: email (order confirmed + receipt)   [emailGuestOrderConfirmed]
//     → Guest: SMS   (order tracking link)          [smsGuestOrderLink]
//     → Host:  email (new order alert)              [emailHostNewOrder]
//
//   transfer.success
//     → Host: email (payout confirmation)           [emailHostPayoutSent]
//
//   transfer.failed / transfer.reversed
//     → DB updated to "failed" (admin reviews)
//
// SMS is intentionally the ONLY use of termii.ts in this file.
// All other notifications are email.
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
      console.warn("[webhook] Invalid Paystack signature");
      return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
    }

    let event: { event: string; data: Record<string, unknown> };
    try {
      event = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    console.log(`[webhook] Event=${event.event} received`);
    const admin = createAdminClient();

    try {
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
          console.log("[webhook] Unhandled event:", event.event);
      }
    } catch (handlerErr) {
      console.error("[webhook] Handler crashed:", handlerErr);
    }

    return NextResponse.json({ received: true });
  } catch (fatalErr) {
    console.error("[webhook] Fatal crash:", fatalErr);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

// ── Typed helper ──────────────────────────────────────────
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

// ── Fetch the host's auth email (from Supabase Auth, not hosts table) ──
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
  try {
    const reference = data.reference as string;
    const amountKobo = data.amount as number;
    // Metadata kept only as last-resort fallback for guest_email.
    // The DB order record is the source of truth.
    const metadata = (data.metadata as Record<string, string>) ?? {};

    if (!reference) {
      console.warn("[webhook] charge.success: no reference");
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
      console.warn(`[webhook] Order not found for ref=${reference}`);
      return;
    }
    // Idempotency: ignore if already processed
    if (order.status !== "pending") {
      console.log(`[webhook] Order ${order.id} already processed (status=${order.status})`);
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
      console.error("[webhook] Event fetch error:", eventErr?.message ?? "Not found");
      return;
    }

    const event = rawEvent as typeof rawEvent & {
      pickup_address: string;
      deadline: string;
    };

    // ── Fetch host profile ─────────────────────────────────
    const { data: host, error: hostErr } = await admin
      .from("hosts")
      .select("id, full_name, bank_name, bank_account_number, subscription_tier")
      .eq("id", event.host_id)
      .single();
    if (hostErr) console.error("[webhook] Host fetch error:", hostErr.message);

    // ── Fetch host auth email ──────────────────────────────
    const hostEmail = await getHostAuthEmail(admin, event.host_id);

    // ── Fee + escrow accounting ────────────────────────────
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

    // Funds into escrow (pending_earnings); released on confirmed receipt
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

    // ── NOTIFICATION 1: Guest SMS — order link ─────────────
    // SMS is the ONLY Termii call in this file.
    // The guest_phone field is always set; guest_whatsapp is optional.
    // We SMS to guest_phone so the message arrives even if WhatsApp
    // is not installed. To enable WhatsApp delivery in the future,
    // see the WHATSAPP HOOK comment in termii.ts → smsGuestOrderLink.
    const guestPhone = order.guest_phone;
    if (guestPhone) {
      smsGuestOrderLink({
        phone: guestPhone,
        guestName: order.guest_name,
        eventTitle: event.title,
        orderId: order.id,
        amountNaira,
      }).catch((err) => console.error("[webhook] Guest SMS failed:", err));
    } else {
      console.log(`[webhook] No guest phone for order ${order.id} — SMS skipped`);
    }

    // ── NOTIFICATION 2: Guest email — full receipt ─────────
    // Primary: DB record (written by initiate-payment before Paystack call).
    // Fallback: Paystack metadata (covers any edge case).
    // The placeholder @orders.asolink.ng addresses are filtered out
    // as they are system-generated and not real guest emails.
    const guestEmailRaw = order.guest_email || metadata.guest_email || null;
    const guestEmail: string | null =
      typeof guestEmailRaw === "string" &&
      guestEmailRaw.includes("@") &&
      !guestEmailRaw.includes("@orders.asolink.ng")
        ? guestEmailRaw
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
      // Normal — guest didn't provide an email. SMS is their only receipt.
      console.log(`[webhook] No guest email for order ${order.id} — email skipped`);
    }

    // ── NOTIFICATION 3: Host email — new order alert ───────
    if (hostEmail) {
      emailHostNewOrder({
        to: hostEmail,
        hostName: host?.full_name ?? "Host",
        guestName: order.guest_name,
        size: order.size,
        amountNaira,
        eventTitle: event.title,
        eventId: event.id,
      }).catch((err) => console.error("[webhook] Host email failed:", err));
    } else {
      console.log(`[webhook] No host email for host ${event.host_id}`);
    }

    console.log(`[webhook] charge.success completed for order ${order.id}`);
  } catch (err) {
    console.error("[webhook] handleChargeSuccess crashed:", err);
    throw err;
  }
}

// ── transfer.success ──────────────────────────────────────
async function handleTransferSuccess(
  data: Record<string, unknown>,
  admin: ReturnType<typeof createAdminClient>
) {
  try {
    const reference = data.transfer_code as string;
    if (!reference) return;

    const { error: updateErr } = await admin
      .from("transactions")
      .update({ status: "success" })
      .eq("paystack_reference", reference)
      .eq("type", "payout_out");
    if (updateErr)
      console.error("[webhook] Transfer success update error:", updateErr.message);

    const { data: txn } = await admin
      .from("transactions")
      .select("amount, host_id")
      .eq("paystack_reference", reference)
      .single();

    if (!txn) return;

    // ── Fetch host profile (for bank details) ──────────────
    const { data: host } = await admin
      .from("hosts")
      .select("full_name, bank_name, bank_account_number, total_earnings")
      .eq("id", txn.host_id)
      .single();

    // ── Fetch host auth email ──────────────────────────────
    const hostEmail = await getHostAuthEmail(admin, txn.host_id);

    // ── NOTIFICATION: Host email — payout confirmation ─────
    if (hostEmail) {
      emailHostPayoutSent({
        to: hostEmail,
        hostName: host?.full_name ?? "Host",
        amountNaira: koboToNaira(txn.amount),
        bankName: host?.bank_name ?? "your bank",
        accountNumber: host?.bank_account_number ?? "****",
        reference,
        newBalanceNaira: koboToNaira(host?.total_earnings ?? 0),
      }).catch((err) => console.error("[webhook] Host payout email failed:", err));
    } else {
      console.log(`[webhook] No host email for payout ref=${reference}`);
    }
  } catch (err) {
    console.error("[webhook] handleTransferSuccess crashed:", err);
    throw err;
  }
}

// ── transfer.failed / transfer.reversed ───────────────────
async function handleTransferFailed(
  data: Record<string, unknown>,
  admin: ReturnType<typeof createAdminClient>
) {
  try {
    const reference = data.transfer_code as string;
    if (!reference) return;

    const { error } = await admin
      .from("transactions")
      .update({ status: "failed" })
      .eq("paystack_reference", reference);
    if (error)
      console.error("[webhook] Transfer failed update error:", error.message);
  } catch (err) {
    console.error("[webhook] handleTransferFailed crashed:", err);
    throw err;
  }
}