// ============================================================
// AsoLink – Termii SMS Service
//
// RESPONSIBILITY (intentionally narrow):
//   SMS is used for ONE guest-facing action only:
//   → Send the order link to the guest after payment succeeds.
//     (Because guests may not check email immediately; a text
//      gets seen within seconds on Nigerian networks.)
//
// Everything else (confirmations, OTPs, host alerts, payouts)
// goes through email.ts — email is the primary notification
// channel for AsoLink.
//
// FUTURE SCALING (WhatsApp Business API):
//   All WhatsApp send points are marked with ── WHATSAPP HOOK ──
//   To enable WhatsApp: flip the `channel` arg from "generic"
//   to "whatsapp" in sendSMS(), or wire up a separate
//   Meta Cloud API client here. The function signatures
//   and call sites in the webhook don't need to change.
//
// TROUBLESHOOTING:
//   SMS not sending? Check Vercel logs for [Termii] errors.
//   Common causes:
//   1. TERMII_API_KEY not set in Vercel env vars
//   2. TERMII_SENDER_ID not approved — use "N-Alert" as fallback
//   3. Phone number format (must start with 234)
// ============================================================

const TERMII_BASE = "https://v3.api.termii.com/api";

function getTermiiKey(): string | null {
  return process.env.TERMII_API_KEY ?? null;
}

// Normalise any Nigerian phone format → 2348012345678
function normalisePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("234")) return digits;
  if (digits.startsWith("0")) return "234" + digits.slice(1);
  if (digits.length === 10) return "234" + digits; // bare 8012345678
  return digits;
}

// ── Core send — retries once on failure ───────────────────
// channel: "generic" = plain SMS (default)
//          "whatsapp" = WhatsApp Business (requires approved Termii plan)
async function sendSMS(
  to: string,
  message: string,
  channel: "generic" | "whatsapp" = "generic"
): Promise<{ success: boolean; error?: string }> {
  const key = getTermiiKey();

  if (!key) {
    console.warn(
      "[Termii] TERMII_API_KEY not set — SMS skipped. Add it in Vercel env vars."
    );
    return { success: false, error: "TERMII_API_KEY not configured" };
  }

  const normalised = normalisePhone(to);
  const sender = process.env.TERMII_SENDER_ID || "N-Alert";

  console.log(
    `[Termii] Sending SMS to ${normalised.slice(0, 9)}**** via sender "${sender}"`
  );

  const body = {
    api_key: key,
    to: normalised,
    from: sender,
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

      const responseText = await res.text();

      if (!res.ok) {
        console.error(
          `[Termii] HTTP ${res.status} attempt ${attempt + 1}:`,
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
      try { parsed = JSON.parse(responseText); } catch { /* non-JSON body, ignore */ }

      if (parsed.code === "ok" || parsed.message_id) {
        console.log(`[Termii] Sent successfully to ${normalised.slice(0, 9)}****`);
        return { success: true };
      }

      // 200 but Termii-level error in body
      console.error(
        `[Termii] 200 but send failed:`,
        responseText.slice(0, 200)
      );
      if (attempt === 1)
        return { success: false, error: responseText.slice(0, 100) };
    } catch (err) {
      console.error(`[Termii] Network error attempt ${attempt + 1}:`, err);
      if (attempt === 1) return { success: false, error: String(err) };
    }
  }

  return { success: false, error: "Max retries exceeded" };
}

// ── PRIMARY FUNCTION ──────────────────────────────────────
// SMS the guest their order tracking link right after payment.
// This is the only SMS sent to guests in normal operation.
//
// ── WHATSAPP HOOK ──
// To send via WhatsApp instead of (or in addition to) SMS:
//   1. Change `sendSMS(phone, message, "generic")`
//      to     `sendSMS(phone, message, "whatsapp")`
//   2. Ensure your Termii account has WhatsApp Business enabled
//   3. Use the guest_whatsapp number if different from guest_phone
export async function smsGuestOrderLink({
  phone,
  guestName,
  eventTitle,
  orderId,
  amountNaira,
}: {
  phone: string;
  guestName: string;
  eventTitle: string;
  orderId: string;
  amountNaira: number;
}): Promise<{ success: boolean; error?: string }> {
  const orderUrl = `${process.env.NEXT_PUBLIC_APP_URL}/order/${orderId}`;
  const firstName = guestName.split(" ")[0];

  const message =
    `Hi ${firstName}! Your N${Math.round(amountNaira).toLocaleString()} payment ` +
    `for ${eventTitle} Aso-Ebi is confirmed. ` +
    `Save your order link: ${orderUrl}`;

  return sendSMS(phone, message, "generic");
  // ── WHATSAPP HOOK: swap "generic" → "whatsapp" above to enable ──
}

// ── Guest: deadline reminder (batch job) ─────────────────
// Called by a scheduled cron — not the webhook.
export async function smsGuestDeadlineReminder({
  phone,
  eventTitle,
  slotsLeft,
  slug,
}: {
  phone: string;
  eventTitle: string;
  slotsLeft: number | null;
  slug: string;
}): Promise<{ success: boolean; error?: string }> {
  const slotsMsg = slotsLeft !== null ? `${slotsLeft} slots left. ` : "";
  const message =
    `Reminder: ${eventTitle} Aso-Ebi deadline is tomorrow! ${slotsMsg}` +
    `Secure your slot: ${process.env.NEXT_PUBLIC_APP_URL}/e/${slug}`;
  return sendSMS(phone, message, "generic");
  // ── WHATSAPP HOOK: swap "generic" → "whatsapp" above to enable ──
}

// ── Admin alert ───────────────────────────────────────────
// Emergency / ops alerts to the admin phone number.
export async function sendAdminAlert({
  message,
}: {
  message: string;
}): Promise<{ success: boolean; error?: string }> {
  const adminPhone = process.env.ADMIN_PHONE;
  if (!adminPhone) {
    console.warn("[Termii] ADMIN_PHONE not set — alert skipped");
    return { success: false, error: "ADMIN_PHONE not configured" };
  }
  return sendSMS(adminPhone, `AsoLink Alert: ${message}`, "generic");
}

// ── DEPRECATED ────────────────────────────────────────────
// These functions are kept so existing import sites don't
// break during migration. They will be removed in a future
// cleanup once all callers are updated.

/** @deprecated Use smsGuestOrderLink */
export const notifyGuestOrderLink = smsGuestOrderLink;

/** @deprecated Host notifications now go through emailHostNewOrder */
export async function notifyHostNewOrder(_args: {
  hostPhone: string;
  guestName: string;
  amount: number;
  size: string;
  totalCollected: number;
}) {
  console.warn("[Termii] notifyHostNewOrder is deprecated — use emailHostNewOrder");
  return { success: false, error: "deprecated" };
}

/** @deprecated Host payout notifications now go through emailHostPayoutSent */
export async function notifyHostPayoutSent(_args: {
  phone: string;
  amount: number;
  bankName: string;
  reference: string;
  balance: number;
}) {
  console.warn("[Termii] notifyHostPayoutSent is deprecated — use emailHostPayoutSent");
  return { success: false, error: "deprecated" };
}

/** @deprecated Event created notifications now go through emailHostEventCreated */
export async function notifyHostEventCreated(_args: {
  phone: string;
  hostName: string;
  eventTitle: string;
  shareUrl: string;
}) {
  console.warn("[Termii] notifyHostEventCreated is deprecated — use emailHostEventCreated");
  return { success: false, error: "deprecated" };
}

/** @deprecated Guest payment confirmed SMS replaced by emailGuestOrderConfirmed */
export async function notifyGuestPaymentConfirmed(_args: {
  phone: string;
  name: string;
  amount: number;
  eventTitle: string;
  size: string;
  orderId: string;
  deadline: string;
  pickupAddress: string;
}) {
  console.warn("[Termii] notifyGuestPaymentConfirmed is deprecated — use emailGuestOrderConfirmed");
  return { success: false, error: "deprecated" };
}

/** @deprecated OTP delivery now goes through emailGuestReceiptOTP */
export async function sendOTP(_args: { phone: string; otp: string }) {
  console.warn("[Termii] sendOTP is deprecated — use emailGuestReceiptOTP for receipt confirmation OTP");
  return { success: false, error: "deprecated" };
}