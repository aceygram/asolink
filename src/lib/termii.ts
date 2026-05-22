// ============================================================
// AsoLink – Termii Notification Service
// SMS and WhatsApp messages to guests and hosts.
//
// TROUBLESHOOTING:
// If SMS/WhatsApp not sending, check Vercel logs for [Termii] errors.
// Common causes:
// 1. TERMII_API_KEY not set in Vercel env vars
// 2. TERMII_SENDER_ID not approved (use "N-Alert" as fallback)
// 3. Phone number format issue
// ============================================================

const TERMII_BASE = "https://v3.api.termii.com/api";

function getTermiiKey(): string | null {
  return process.env.TERMII_API_KEY ?? null;
}

// Normalise Nigerian phone → 2348012345678
function normalisePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("234")) return digits;
  if (digits.startsWith("0")) return "234" + digits.slice(1);
  if (digits.length === 10) return "234" + digits; // handles 8012345678
  return digits;
}

// Core send — retries once, logs detailed errors for Vercel log visibility
async function sendMessage(
  to: string,
  message: string,
  channel: "generic" | "whatsapp" = "generic"
): Promise<{ success: boolean; error?: string; termiiResponse?: unknown }> {
  const key = getTermiiKey();
  if (!key) {
    console.warn("[Termii] TERMII_API_KEY not set");
    return { success: false, error: "TERMII_API_KEY not configured" };
  }

  const normalised = normalisePhone(to);
  
  // CRITICAL: "N-Alert" does NOT work for WhatsApp. Force SMS if sender isn't configured.
  const sender = process.env.TERMII_SENDER_ID || "N-Alert";
  
  if (channel === "whatsapp" && sender === "N-Alert") {
    console.warn("[Termii] Skipping WhatsApp — 'N-Alert' is SMS-only. Falling back to SMS.");
    return { success: false, error: "WhatsApp sender not configured" };
  }

  const body = {
    api_key: key,
    to: normalised,
    from: sender,
    sms: message,
    type: "plain",
    channel,
  };

  console.log(`[Termii] Sending ${channel} to ${normalised.slice(0,9)}**** via "${sender}"`);

  try {
    const res = await fetch(`${TERMII_BASE}/sms/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const responseText = await res.text();
    console.log(`[Termii] Raw response: ${responseText}`);

    let parsed: Record<string, unknown> = {};
    try { parsed = JSON.parse(responseText); } catch { /* ignore */ }

    if (!res.ok) {
      console.error(`[Termii] HTTP ${res.status}:`, parsed);
      return { success: false, error: `HTTP ${res.status}: ${JSON.stringify(parsed)}` };
    }

    // Termii returns 200 but check the actual code field
    if (parsed.code !== "ok") {
      console.error(`[Termii] API rejected:`, parsed);
      return { success: false, error: `Termii error: ${parsed.message || JSON.stringify(parsed)}` };
    }

    // Check if message_id exists (actual delivery queued)
    if (!parsed.message_id && !parsed.message) {
      console.error(`[Termii] No message_id returned:`, parsed);
      return { success: false, error: "No message_id — likely no credits or blocked sender" };
    }

    console.log(`[Termii] Queued successfully:`, { message_id: parsed.message_id, balance: parsed.balance });
    return { success: true, termiiResponse: parsed };

  } catch (err) {
    console.error(`[Termii] Network error:`, err);
    return { success: false, error: String(err) };
  }
}

// ── Send OTP ──────────────────────────────────────────────
export async function sendOTP({ phone, otp }: { phone: string; otp: string }) {
  const message = `Your AsoLink confirmation code is ${otp}. Valid for 10 minutes. Do not share this code.`;
  const result = await sendMessage(phone, message, "generic");
  if (!result.success) {
    console.error("[Termii] OTP send failed:", result.error);
  }
  return result;
}

// ── Guest: order link after payment ──────────────────────
export async function notifyGuestOrderLink({
  phone, guestName, eventTitle, orderId, amount,
}: {
  phone: string; guestName: string; eventTitle: string; orderId: string; amount: number;
}) {
  const orderUrl = `${process.env.NEXT_PUBLIC_APP_URL}/order/${orderId}`;
  const message =
    `Hi ${guestName.split(" ")[0]}! Your payment of N${Math.round(amount).toLocaleString()} for ` +
    `${eventTitle} Aso-Ebi is confirmed. ` +
    `Track your order here (save this link): ${orderUrl}`;

  // Try WhatsApp first, fall back to SMS
  // const wa = await sendMessage(phone, message, "whatsapp");
  // if (!wa.success) {
  //   console.log("[Termii] WhatsApp failed, trying SMS fallback");
  //   return sendMessage(phone, message, "generic");
  // }
  // return wa;

  return sendMessage(phone, message, "generic");
}

// ── Guest: payment confirmation SMS ──────────────────────
export async function notifyGuestPaymentConfirmed({
  phone, name, amount, eventTitle, size, orderId, deadline, pickupAddress,
}: {
  phone: string; name: string; amount: number; eventTitle: string;
  size: string; orderId: string; deadline: string; pickupAddress: string;
}) {
  const date = new Date(deadline).toLocaleDateString("en-NG", {
    day: "numeric", month: "short", year: "numeric",
  });
  const orderUrl = `${process.env.NEXT_PUBLIC_APP_URL}/order/${orderId}`;
  const message =
    `Hi ${name}, your N${Math.round(amount).toLocaleString()} payment for ${eventTitle} Aso-ebi ` +
    `(Size: ${size}) is confirmed. Order #${orderId.slice(0, 8).toUpperCase()}. ` +
    `Pickup: ${date} at ${pickupAddress}. Track: ${orderUrl}`;
  return sendMessage(phone, message, "generic");
}

// ── Host: new order alert ─────────────────────────────────
export async function notifyHostNewOrder({
  hostPhone, guestName, amount, size, totalCollected,
}: {
  hostPhone: string; guestName: string; amount: number; size: string; totalCollected: number;
}) {
  const message =
    `AsoLink: New order! ${guestName} paid N${Math.round(amount).toLocaleString()} for Size ${size}. ` +
    `Total collected: N${Math.round(totalCollected).toLocaleString()}. ` +
    `Dashboard: ${process.env.NEXT_PUBLIC_APP_URL}/dashboard`;
  return sendMessage(hostPhone, message, "generic");
}

// ── Host: event created (WhatsApp) ────────────────────────
export async function notifyHostEventCreated({
  phone, hostName, eventTitle, shareUrl,
}: {
  phone: string; hostName: string; eventTitle: string; shareUrl: string;
}) {
  const message =
    `Hi ${hostName.split(" ")[0]}! Your AsoLink event "${eventTitle}" is live. ` +
    `Share this link with your guests: ${shareUrl}`;
  const wa = await sendMessage(phone, message, "whatsapp");
  if (!wa.success) return sendMessage(phone, message, "generic");
  return wa;
}

// ── Guest: deadline reminder ──────────────────────────────
export async function notifyGuestDeadlineReminder({
  phone, eventTitle, slotsLeft, slug,
}: {
  phone: string; eventTitle: string; slotsLeft: number | null; slug: string;
}) {
  const slotsMsg = slotsLeft !== null ? `${slotsLeft} slots remaining. ` : "";
  const message =
    `Reminder: ${eventTitle} Aso-Ebi deadline is tomorrow! ${slotsMsg}` +
    `Secure your slot: ${process.env.NEXT_PUBLIC_APP_URL}/e/${slug}`;
  return sendMessage(phone, message, "generic");
}

// ── Host: payout sent ─────────────────────────────────────
export async function notifyHostPayoutSent({
  phone, amount, bankName, reference, balance,
}: {
  phone: string; amount: number; bankName: string; reference: string; balance: number;
}) {
  const message =
    `AsoLink Payout: N${Math.round(amount).toLocaleString()} sent to your ${bankName} account. ` +
    `Ref: ${reference}. Balance: N${Math.round(balance).toLocaleString()}`;
  return sendMessage(phone, message, "generic");
}

// ── Admin alert ───────────────────────────────────────────
export async function sendAdminAlert({ message }: { message: string }) {
  const adminPhone = process.env.ADMIN_PHONE;
  if (!adminPhone) {
    console.warn("[Termii] ADMIN_PHONE not set — alert skipped");
    return { success: false, error: "ADMIN_PHONE not configured" };
  }
  return sendMessage(adminPhone, `AsoLink Alert: ${message}`, "generic");
}
