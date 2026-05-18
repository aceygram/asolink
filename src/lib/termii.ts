// ============================================================
// AsoLink – Termii Notification Service
// SMS and WhatsApp messages to guests and hosts.
// All calls are server-side only.
// ============================================================

const TERMII_BASE = "https://v3.api.termii.com/api";

function getTermiiKey(): string {
  const key = process.env.TERMII_API_KEY;
  if (!key) throw new Error("TERMII_API_KEY is not set");
  return key;
}

// Normalise Nigerian phone → 2348012345678
function normalisePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("234")) return digits;
  if (digits.startsWith("0")) return "234" + digits.slice(1);
  return digits;
}

// Core send — retries once on network error
async function sendMessage(
  to: string,
  message: string,
  channel: "generic" | "whatsapp" = "generic"
): Promise<{ success: boolean; error?: string }> {
  const body = {
    api_key: getTermiiKey(),
    to: normalisePhone(to),
    from: process.env.TERMII_SENDER_ID || "N-Alert",
    sms: message,
    type: "plain",
    channel,
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${TERMII_BASE}/sms/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.text();
        console.error(`[Termii] attempt ${attempt + 1} failed:`, err);
        if (attempt === 1) return { success: false, error: err };
        continue;
      }
      return { success: true };
    } catch (err) {
      console.error(`[Termii] Network error attempt ${attempt + 1}:`, err);
      if (attempt === 1) return { success: false, error: String(err) };
    }
  }
  return { success: false, error: "Max retries exceeded" };
}

// ── Send OTP ──────────────────────────────────────────────
// Uses Termii's dedicated token API for better deliverability
export async function sendOTP({ phone, otp }: { phone: string; otp: string }) {
  const key = getTermiiKey();
  // Try Termii token API first (higher deliverability for 6-digit codes)
  try {
    const res = await fetch(`${TERMII_BASE}/sms/otp/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: key,
        message_type: "NUMERIC",
        to: normalisePhone(phone),
        from: process.env.TERMII_SENDER_ID || "N-Alert",
        channel: "generic",
        pin_attempts: 3,
        pin_time_to_live: 10,
        pin_length: 6,
        pin_placeholder: "< 1234 >",
        message_text: `Your AsoLink receipt confirmation code is < 1234 >. Valid for 10 minutes. Do not share.`,
        pin_type: "NUMERIC",
      }),
    });
    if (res.ok) {
      const data = await res.json();
      // Return the pin_id so we can verify later
      return { success: true, pin_id: data.pinId as string };
    }
  } catch {
    // Fall through to plain SMS
  }

  // Fallback: plain SMS with the OTP we generated ourselves
  const message = `Your AsoLink confirmation code is ${otp}. Valid for 10 minutes. Do not share this code.`;
  const result = await sendMessage(phone, message);
  return result;
}

// ── Guest Payment Confirmation ────────────────────────────
export async function notifyGuestPaymentConfirmed({
  phone, name, amount, eventTitle, size, orderId, deadline, pickupAddress,
}: {
  phone: string; name: string; amount: number; eventTitle: string;
  size: string; orderId: string; deadline: string; pickupAddress: string;
}) {
  const date = new Date(deadline).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
  const orderUrl = `${process.env.NEXT_PUBLIC_APP_URL}/order/${orderId}`;
  const message =
    `Hi ${name}, your ₦${amount.toLocaleString()} payment for ${eventTitle} Aso-ebi (Size: ${size}) is confirmed. ` +
    `Order #${orderId.slice(0,8).toUpperCase()}. Pickup: ${date} at ${pickupAddress}. ` +
    `Track order: ${orderUrl}`;
  return sendMessage(phone, message);
}

// ── Host New Order Alert ──────────────────────────────────
export async function notifyHostNewOrder({
  hostPhone, guestName, amount, size, totalCollected,
}: {
  hostPhone: string; guestName: string; amount: number; size: string; totalCollected: number;
}) {
  const message =
    `AsoLink: New order! ${guestName} paid ₦${amount.toLocaleString()} for Size ${size}. ` +
    `Total collected: ₦${totalCollected.toLocaleString()}. Dashboard: ${process.env.NEXT_PUBLIC_APP_URL}/dashboard`;
  return sendMessage(hostPhone, message);
}

// ── Guest Deadline Reminder ───────────────────────────────
export async function notifyGuestDeadlineReminder({
  phone, eventTitle, slotsLeft, slug,
}: {
  phone: string; eventTitle: string; slotsLeft: number | null; slug: string;
}) {
  const slotsMsg = slotsLeft !== null ? `${slotsLeft} slots remaining. ` : "";
  const message =
    `Reminder: ${eventTitle} Aso-Ebi deadline is tomorrow! ${slotsMsg}` +
    `Secure your slot: ${process.env.NEXT_PUBLIC_APP_URL}/e/${slug}`;
  return sendMessage(phone, message);
}

// ── Host Payout Confirmation ──────────────────────────────
export async function notifyHostPayoutSent({
  phone, amount, bankName, reference, balance,
}: {
  phone: string; amount: number; bankName: string; reference: string; balance: number;
}) {
  const message =
    `AsoLink Payout: ₦${amount.toLocaleString()} sent to your ${bankName} account. ` +
    `Ref: ${reference}. Balance: ₦${balance.toLocaleString()}`;
  return sendMessage(phone, message);
}

// ── Host Event Created (WhatsApp) ─────────────────────────
export async function notifyHostEventCreated({
  phone, hostName, eventTitle, shareUrl,
}: {
  phone: string; hostName: string; eventTitle: string; shareUrl: string;
}) {
  const message =
    `Hi ${hostName.split(" ")[0]}! Your AsoLink event *${eventTitle}* is live. ` +
    `Share this link with your guests: ${shareUrl}`;
  // Try WhatsApp first, fall back to SMS
  const wa = await sendMessage(phone, message, "whatsapp");
  if (!wa.success) return sendMessage(phone, message, "generic");
  return wa;
}

// ── Guest Order Link (WhatsApp + SMS) ────────────────────
export async function notifyGuestOrderLink({
  phone, guestName, eventTitle, orderId, amount,
}: {
  phone: string; guestName: string; eventTitle: string; orderId: string; amount: number;
}) {
  const orderUrl = `${process.env.NEXT_PUBLIC_APP_URL}/order/${orderId}`;
  const message =
    `Hi ${guestName.split(" ")[0]}! Your ₦${amount.toLocaleString()} payment for *${eventTitle}* Aso-Ebi is confirmed. ` +
    `Track your order here (save this link!): ${orderUrl}`;
  const wa = await sendMessage(phone, message, "whatsapp");
  if (!wa.success) return sendMessage(phone, message, "generic");
  return wa;
}

// ── Admin Alert ───────────────────────────────────────────
export async function sendAdminAlert({ message }: { message: string }) {
  const adminPhone = process.env.ADMIN_PHONE;
  if (!adminPhone) {
    console.warn("[termii] ADMIN_PHONE not set — skipping admin alert");
    return { success: false, error: "ADMIN_PHONE not configured" };
  }
  return sendMessage(adminPhone, `AsoLink Alert: ${message}`);
}
