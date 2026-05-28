import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { verifyPaystackSignature, calculatePlatformFee } from "@/lib/paystack";
import {
  notifyHostNewOrder,
  notifyHostPayoutSent,
  notifyGuestOrderLink,
} from "@/lib/termii";
import {
  emailHostNewOrder,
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
      // Log the crash but still return 200 so Paystack stops retrying
      console.error("[webhook] Handler crashed:", handlerErr);
    }

    return NextResponse.json({ received: true });
  } catch (fatalErr) {
    console.error("[webhook] Fatal crash:", fatalErr);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

async function handleChargeSuccess(
  data: Record<string, unknown>,
  admin: ReturnType<<typeof createAdminClient>
) {
  try {
    const reference = data.reference as string;
    const amountKobo = data.amount as number;
    const metadata = (data.metadata as Record<string, string>) ?? {};

    if (!reference) {
      console.warn("[webhook] No reference in charge.success");
      return;
    }

    console.log(`[webhook] Processing charge.success ref=${reference}`);

    const { data: order, error: orderErr } = await admin
      .from("orders")
      .select(
        "id, status, event_id, guest_name, guest_phone, guest_whatsapp, guest_email, size, delivery_type"
      )
      .eq("paystack_reference", reference)
      .single();

    if (orderErr) {
      console.error("[webhook] Order fetch error:", orderErr.message);
    }
    if (!order) {
      console.warn(`[webhook] Order not found for ref=${reference}`);
      return;
    }
    if (order.status !== "pending") {
      console.log(
        `[webhook] Order ${order.id} already processed (status=${order.status})`
      );
      return;
    }

    // Mark as paid
    const { error: updateErr } = await admin
      .from("orders")
      .update({ status: "paid", amount_paid: amountKobo })
      .eq("id", order.id);

    if (updateErr) {
      console.error("[webhook] Order update error:", updateErr.message);
    }

    // Fetch event
    const { data: rawEvent, error: eventErr } = await admin
      .from("events")
      .select(
        "id, title, slug, pickup_address, deadline, host_id, price_per_unit"
      )
      .eq("id", order.event_id)
      .single();

    if (eventErr || !rawEvent) {
      console.error(
        "[webhook] Event fetch error:",
        eventErr?.message ?? "No event found"
      );
      return;
    }

    const event = rawEvent as typeof rawEvent & {
      pickup_address: string;
      deadline: string;
    };

    // Fetch host
    const { data: host, error: hostErr } = await admin
      .from("hosts")
      .select("id, full_name, phone, subscription_tier")
      .eq("id", event.host_id)
      .single();

    if (hostErr) {
      console.error("[webhook] Host fetch error:", hostErr.message);
    }

    // Safely get host email via auth admin
    let hostEmail: string | null = null;
    try {
      const authAdmin = (admin as any).auth?.admin;
      if (authAdmin?.getUserById) {
        const { data: hostUserData, error: hostUserErr } =
          await authAdmin.getUserById(event.host_id);
        if (hostUserErr) {
          console.error("[webhook] getUserById error:", hostUserErr.message);
        } else {
          hostEmail = hostUserData?.user?.email ?? null;
        }
      } else {
        console.warn(
          "[webhook] admin.auth.admin unavailable — check SUPABASE_SERVICE_ROLE_KEY"
        );
      }
    } catch (e) {
      console.error("[webhook] Host user fetch crashed:", e);
    }

    const feeKobo = calculatePlatformFee(
      amountKobo,
      (host?.subscription_tier as "free" | "premium" | "pro") ?? "free"
    );
    const netAmount = amountKobo - feeKobo;

    // Record transactions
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

    if (txnErr) {
      console.error("[webhook] Transaction insert error:", txnErr.message);
    }

    // Update pending earnings
    try {
      const { error: rpcErr } = await admin.rpc("add_to_pending_earnings", {
        host_id: event.host_id,
        amount: netAmount,
      });
      if (rpcErr) {
        console.error("[webhook] RPC error:", rpcErr.message);
      }
    } catch (e) {
      console.error("[webhook] RPC crashed:", e);
    }

    // Totals for host SMS
    const { data: totals } = await admin
      .from("transactions")
      .select("amount")
      .eq("host_id", event.host_id)
      .eq("type", "payment_in")
      .eq("status", "success");

    const totalCollectedKobo = (totals ?? []).reduce(
      (s: number, t: { amount: number }) => s + t.amount,
      0
    );
    const amountNaira = koboToNaira(amountKobo);

    // ── GUEST SMS / WhatsApp (order link) ──
    const guestPhone = order.guest_whatsapp || order.guest_phone || null;
    if (guestPhone) {
      notifyGuestOrderLink({
        phone: guestPhone,
        guestName: order.guest_name,
        eventTitle: event.title,
        orderId: order.id,
        amount: amountNaira,
      }).catch((err) =>
        console.error("[webhook] Guest SMS/WhatsApp failed:", err)
      );
    } else {
      console.log(`[webhook] No guest phone for order ${order.id}`);
    }

    // ── HOST SMS ──
    if (host?.phone) {
      notifyHostNewOrder({
        hostPhone: host.phone,
        guestName: order.guest_name,
        amount: amountNaira,
        size: order.size,
        totalCollected: koboToNaira(totalCollectedKobo),
      }).catch((err) => console.error("[webhook] Host SMS failed:", err));
    }

    // ── HOST EMAIL ──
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

    // ── GUEST EMAIL (receipt + order link) ──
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
      console.log(`[webhook] No valid guest email for order ${order.id}`);
    }

    console.log(`[webhook] charge.success completed for order ${order.id}`);
  } catch (err) {
    console.error("[webhook] handleChargeSuccess crashed:", err);
    throw err; // Let the outer POST catch it so we still return 200
  }
}

async function handleTransferSuccess(
  data: Record<string, unknown>,
  admin: ReturnType<<typeof createAdminClient>
) {
  try {
    const reference = data.transfer_code as string;
    if (!reference) return;

    const { error: updateErr } = await admin
      .from("transactions")
      .update({ status: "success" })
      .eq("paystack_reference", reference)
      .eq("type", "payout_out");

    if (updateErr) {
      console.error("[webhook] Transfer success update error:", updateErr.message);
    }

    const { data: txn } = await admin
      .from("transactions")
      .select("amount, host_id")
      .eq("paystack_reference", reference)
      .single();

    if (!txn) return;

    const { data: host } = await admin
      .from("hosts")
      .select("phone, total_earnings, bank_name")
      .eq("id", txn.host_id)
      .single();

    if (host?.phone) {
      notifyHostPayoutSent({
        phone: host.phone,
        amount: koboToNaira(txn.amount),
        bankName: host.bank_name ?? "your bank",
        reference,
        balance: koboToNaira(host.total_earnings),
      }).catch(console.error);
    }
  } catch (err) {
    console.error("[webhook] handleTransferSuccess crashed:", err);
    throw err;
  }
}

async function handleTransferFailed(
  data: Record<string, unknown>,
  admin: ReturnType<<typeof createAdminClient>
) {
  try {
    const reference = data.transfer_code as string;
    if (!reference) return;

    const { error } = await admin
      .from("transactions")
      .update({ status: "failed" })
      .eq("paystack_reference", reference);

    if (error) {
      console.error("[webhook] Transfer failed update error:", error.message);
    }
  } catch (err) {
    console.error("[webhook] handleTransferFailed crashed:", err);
    throw err;
  }
}