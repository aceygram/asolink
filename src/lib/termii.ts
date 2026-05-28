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

function normalisePhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("234")) return digits;
  if (digits.startsWith("0")) return "234" + digits.slice(1);
  if (digits.length === 10) return "234" + digits;
  return digits.length > 0 ? digits : null;
}

async function sendMessage(
  to: string | null | undefined,
  message: string,
  channel: "generic" | "whatsapp" = "generic"
): Promise<{ success: boolean; error?: string }> {
  const key = getTermiiKey();
  if (!key) {
    console.warn("[Termii] TERMII_API_KEY not set — SMS skipped.");
    return { success: false, error: "TERMII_API_KEY not configured" };
  }

  const normalised = normalisePhone(to);
  if (!normalised) {
    console.warn("[Termii] Invalid or missing phone number:", to);
    return { success: false, error: "Invalid phone number" };
  }

  const sender = process.env.TERMII_SENDER_ID || "Asolink NG";

  const body = {
    api_key: key,
    to: normalised,
    from: sender,
    sms: message,
    type: "plain",
    channel,
  };

  console.log(
    `[Termii] Sending ${channel} to ${normalised.slice(0, 9)}**** via sender "${sender}"`
  );

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${TERMII_BASE}/sms/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const responseText = await res.text();

      if (!res.ok) {
        console.error(
          `[Termii] HTTP ${res.status} on attempt ${attempt + 1}:`,
          responseText.slice(0, 200)
        );
        if (attempt === 1)
          return {
            success: false,
            error: `HTTP ${res.status}: ${responseText.slice(0, 100)}`,
          };
        await new Promise((r) => setTimeout(r, 1000));
        continue;
      }

      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(responseText);
      } catch {
        /* ignore */
      }

      if (parsed.code === "ok" || parsed.message_id) {
        console.log(`[Termii] Sent successfully to ${normalised.slice(0, 9)}****`);
        return { success: true };
      } else {
        console.error(
          `[Termii] Send failed (200 but error):`,
          responseText.slice(0, 200)
        );
        if (attempt === 1)
          return { success: false, error: responseText.slice(0, 100) };
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
    } catch (err) {
      console.error(`[Termii] Network error attempt ${attempt + 1}:`, err);
      if (attempt === 1) return { success: false, error: String(err) };
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  return { success: false, error: "Max retries exceeded" };
}

// ── Send OTP ──
export async function sendOTP({
  phone,
  otp,
}: {
  phone: string | null | undefined;
  otp: string;
}) {
  if (!phone) {
    console.warn("[Termii] sendOTP: no phone provided");
    return { success: false, error: "No phone" };
  }
  const message = `Your AsoLink confirmation code is ${otp}. Valid for 10 minutes. Do not share this code.`;
  const result = await sendMessage(phone, message, "generic");
  if (!result.success) {
    console.error("[Termii] OTP send failed:", result.error);
  }
  return result;
}

// ── Guest: order link after payment ──
export async function notifyGuestOrderLink({
  phone,
  guestName,
  eventTitle,
  orderId,
  amount,
}: {
  phone: string | null | undefined;
  guestName: string;
  eventTitle: string;
  orderId: string;
  amount: number;
}) {
  if (!phone) {
    console.warn("[Termii] notifyGuestOrderLink: no phone");
    return { success: false, error: "No phone" };
  }
  const orderUrl = `${process.env.NEXT_PUBLIC_APP_URL}/order/${orderId}`;
  const message =
    `Hi ${guestName.split(" ")[0]}! Your payment of N${Math.round(
      amount
    ).toLocaleString()} for ` +
    `${eventTitle} Aso-Ebi is confirmed. ` +
    `Track your order here (save this link): ${orderUrl}`;

  const wa = await sendMessage(phone, message, "whatsapp");
  if (!wa.success) {
    console.log("[Termii] WhatsApp failed, trying SMS fallback");
    return sendMessage(phone, message, "generic");
  }
  return wa;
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
