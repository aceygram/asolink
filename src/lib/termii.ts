// ============================================================
// AsoLink – Termii Notification Service
//
// Handles SMS and WhatsApp messages to guests and hosts.
// All calls are server-side only (API key never exposed).
// ============================================================

const TERMII_BASE = "https://v3.api.termii.com/api";

function getTermiiKey(): string {
  const key = process.env.TERMII_API_KEY;
  if (!key) throw new Error("TERMII_API_KEY is not set");
  return key;
}

// ── Normalise Nigerian phone number ───────────────────────
// Accepts: 08012345678, +2348012345678, 2348012345678
// Returns: 2348012345678 (international format without +)
function normalisePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("234")) return digits;
  if (digits.startsWith("0")) return "234" + digits.slice(1);
  return digits;
}

// ── Core send function ────────────────────────────────────
async function sendMessage(to: string, message: string, channel: "generic" | "whatsapp" = "generic") {
  const apiKey = getTermiiKey();
  const senderId = process.env.TERMII_SENDER_ID || "AsoLink";

  const body = {
    api_key: apiKey,
    to: normalisePhone(to),
    from: senderId,
    sms: message,
    type: "plain",
    channel,
  };

  try {
    const res = await fetch(`${TERMII_BASE}/sms/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const error = await res.text();
      console.error(`[Termii] Failed to send to ${normalisePhone(to).slice(0, 6)}*****:`, error);
      return { success: false, error };
    }

    return { success: true };
  } catch (err) {
    // Don't throw – notifications are non-critical and should not break payment flows
    console.error("[Termii] Network error:", err);
    return { success: false, error: String(err) };
  }
}

// ── Notification Templates ────────────────────────────────

/**
 * Sent to guest after successful payment.
 */
export async function notifyGuestPaymentConfirmed({
  phone,
  name,
  amount, // in naira
  eventTitle,
  size,
  orderId,
  deadline,
  pickupAddress,
}: {
  phone: string;
  name: string;
  amount: number;
  eventTitle: string;
  size: string;
  orderId: string;
  deadline: string;
  pickupAddress: string;
}) {
  const shortId = orderId.slice(0, 8).toUpperCase();
  const date = new Date(deadline).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const message =
    `Hi ${name}, your ₦${amount.toLocaleString()} payment for ${eventTitle} Aso-ebi ` +
    `(Size: ${size}) is confirmed. Order #${shortId}. ` +
    `Pickup: ${date} at ${pickupAddress}. Track: ${process.env.NEXT_PUBLIC_APP_URL}/order/${orderId}`;

  return sendMessage(phone, message);
}

/**
 * Sent to host when a new order is paid.
 */
export async function notifyHostNewOrder({
  hostPhone,
  guestName,
  amount, // naira
  size,
  totalCollected, // naira
}: {
  hostPhone: string;
  guestName: string;
  amount: number;
  size: string;
  totalCollected: number;
}) {
  const message =
    `AsoLink: New order! ${guestName} paid ₦${amount.toLocaleString()} for Size ${size}. ` +
    `Total collected: ₦${totalCollected.toLocaleString()}. ` +
    `Dashboard: ${process.env.NEXT_PUBLIC_APP_URL}/dashboard`;

  return sendMessage(hostPhone, message);
}

/**
 * Deadline reminder sent 24h before deadline to unpaid guests.
 */
export async function notifyGuestDeadlineReminder({
  phone,
  eventTitle,
  slotsLeft,
  slug,
}: {
  phone: string;
  eventTitle: string;
  slotsLeft: number | null;
  slug: string;
}) {
  const slotsMsg = slotsLeft !== null ? `${slotsLeft} slots remaining.` : "";
  const message =
    `Reminder: ${eventTitle} Aso-ebi deadline is tomorrow! ${slotsMsg} ` +
    `Secure your slot now: ${process.env.NEXT_PUBLIC_APP_URL}/e/${slug}`;

  return sendMessage(phone, message);
}

/**
 * Sent to host when payout is successful.
 */
export async function notifyHostPayoutSent({
  phone,
  amount, // naira
  bankName,
  reference,
  balance, // naira
}: {
  phone: string;
  amount: number;
  bankName: string;
  reference: string;
  balance: number;
}) {
  const message =
    `AsoLink Payout: ₦${amount.toLocaleString()} has been sent to your ${bankName} account. ` +
    `Ref: ${reference}. Available balance: ₦${balance.toLocaleString()}`;

  return sendMessage(phone, message);
}

/**
 * OTP for phone-based order confirmation.
 */
export async function sendOTP({
  phone,
  otp,
}: {
  phone: string;
  otp: string;
}) {
  const message = `Your AsoLink verification code is ${otp}. Valid for 10 minutes. Do not share.`;
  return sendMessage(phone, message);
}

/**
 * Send a plain alert SMS to the admin phone.
 * Used for webhook health alerts and critical system events.
 */
export async function sendAdminAlert({
  message,
}: {
  message: string;
}) {
  const adminPhone = process.env.ADMIN_PHONE;
  if (!adminPhone) {
    console.warn("[termii] ADMIN_PHONE not set — skipping admin alert");
    return { success: false, error: "ADMIN_PHONE not configured" };
  }
  return sendMessage(adminPhone, `AsoLink Alert: ${message}`);
}
