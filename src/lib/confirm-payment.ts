// Server only. Used by the webhook, verify page and cron.
import { createAdminClient } from "@/lib/supabase-server";
import { calculatePlatformFee } from "@/lib/paystack";
import { smsGuestOrderLink, sendAdminAlert } from "@/lib/termii";
import { emailGuestOrderConfirmed, emailHostNewOrder } from "@/lib/email";
import { koboToNaira } from "@/utils/formatters";

export async function confirmPayment(reference: string, paidKobo: number) {
  const admin = createAdminClient();
  const { data: order, error } = await admin
    .from("orders")
    .select("id, status, event_id, amount_paid, guest_name, guest_phone, guest_email, size, delivery_type, paystack_reference, previous_references")
    .or(`paystack_reference.eq.${reference},previous_references.cs.{${reference}}`)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!order) return;
  if (order.status !== "pending") {
    if (order.paystack_reference !== reference) {
      await sendAdminAlert({ message: `Possible double payment, refund check needed: ${reference}` }).catch(console.error);
    }
    return;
  }
  if (paidKobo < order.amount_paid) {
    console.error("[confirm-payment] Underpaid:", reference, paidKobo, order.amount_paid);
    return;
  }

  const { data: event } = await admin
    .from("events").select("id, title, host_id, pickup_address, deadline")
    .eq("id", order.event_id).single();
  if (!event) throw new Error(`No event for order ${order.id}`);
  const { data: host } = await admin
    .from("hosts").select("full_name, subscription_tier").eq("id", event.host_id).single();

  // Paid through an older checkout link: record the reference that holds the money
  if (order.paystack_reference !== reference) {
    const others = [...order.previous_references.filter((r: string) => r !== reference), order.paystack_reference];
    const { error: swapError } = await admin.from("orders")
      .update({ paystack_reference: reference, previous_references: others })
      .eq("id", order.id).eq("status", "pending");
    if (swapError) throw new Error(swapError.message);
  }

  const { data: claimed, error: rpcError } = await admin.rpc("confirm_payment", {
    p_order_id: order.id,
    p_fee: calculatePlatformFee(order.amount_paid, host?.subscription_tier ?? "free"),
  });
  if (rpcError) throw new Error(rpcError.message);
  if (!claimed) return; // another request got there first and sends the messages

  const amountNaira = koboToNaira(order.amount_paid);
  const common = { guestName: order.guest_name, eventTitle: event.title, amountNaira };
  const jobs: Promise<unknown>[] = [
    smsGuestOrderLink({ ...common, phone: order.guest_phone, orderId: order.id }),
  ];
  if (order.guest_email) {
    jobs.push(emailGuestOrderConfirmed({
      ...common, to: order.guest_email, size: order.size, orderId: order.id,
      pickupAddress: event.pickup_address, deadline: event.deadline, deliveryType: order.delivery_type,
    }));
  }
  const { data: auth } = await admin.auth.admin.getUserById(event.host_id);
  if (auth?.user?.email) {
    jobs.push(emailHostNewOrder({
      ...common, to: auth.user.email, hostName: host?.full_name ?? "Host",
      size: order.size, eventId: event.id,
    }));
  }
  (await Promise.allSettled(jobs)).forEach((r) => {
    if (r.status === "rejected") console.error("[confirm-payment] Notification failed:", r.reason);
  });
}
