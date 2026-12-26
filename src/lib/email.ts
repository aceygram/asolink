// AsoLink email service (Resend). Server only: never import in client code.
// Layout uses tables + inline styles because Gmail ignores flexbox.

const FROM = process.env.EMAIL_FROM ?? "onboarding@resend.dev";
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://asolink.vercel.app";

async function sendEmail(to: string, subject: string, html: string): Promise<{ success: boolean; error?: string }> {
  try {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new Error("RESEND_API_KEY is not set");
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to, subject, html }),
    });
    if (!res.ok) {
      const error = await res.text();
      console.error("[email] Resend error:", error);
      return { success: false, error };
    }
    return { success: true };
  } catch (err) {
    console.error("[email] Network error:", err);
    return { success: false, error: String(err) };
  }
}

// ── Building blocks ───────────────────────────────────────
// Escape anything typed by a user so it cannot inject HTML or fake links
const esc = (v: string) =>
  v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;
const shortId = (id: string) => `#${id.slice(0, 8).toUpperCase()}`;

const p = (html: string) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#57514C">${html}</p>`;
const small = (html: string) => `<p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#8A837D">${html}</p>`;
const bold = (v: string) => `<strong style="color:#1A1714">${esc(v)}</strong>`;

const amount = (label: string, n: number) =>
  `<div style="background:#EEF6F2;border-radius:14px;padding:20px;text-align:center;margin:0 0 20px">
    <div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#57514C">${label}</div>
    <div style="font-size:34px;font-weight:800;color:#0D6E4B;margin-top:4px">${naira(n)}</div>
  </div>`;

// Label on the left, value on the right
const details = (rows: Array<[string, string]>) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 20px">${rows
    .map(([label, value]) =>
      `<tr>
        <td style="padding:12px 16px 12px 0;border-bottom:1px solid #EFECE6;font-size:14px;color:#8A837D;vertical-align:top;white-space:nowrap">${label}:</td>
        <td align="right" style="padding:12px 0;border-bottom:1px solid #EFECE6;font-size:14px;font-weight:600;color:#1A1714;word-break:break-word">${esc(value)}</td>
      </tr>`)
    .join("")}</table>`;

const button = (text: string, url: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px auto 0"><tr>
    <td style="background:#0D6E4B;border-radius:12px">
      <a href="${esc(url)}" style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none">${text}</a>
    </td></tr></table>`;

const code = (otp: string) =>
  `<div style="background:#F3F2EE;border-radius:14px;padding:22px;text-align:center;margin:0 0 16px;font-family:monospace;font-size:34px;font-weight:800;letter-spacing:8px;color:#0D6E4B">${esc(otp)}</div>`;

const notice = (html: string) =>
  `<div style="background:#FFF8E7;border-left:4px solid #C8952A;border-radius:8px;padding:12px 16px;margin:0 0 16px;font-size:13px;line-height:1.6;color:#6F5300">${html}</div>`;

const linkBox = (url: string) =>
  `<div style="background:#F3F2EE;border-radius:12px;padding:14px;margin:0 0 16px;font-family:monospace;font-size:13px;word-break:break-all;color:#1A1714">${esc(url)}</div>`;

const wrap = (title: string, body: string) =>
  `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F6F4EF;font-family:'Helvetica Neue',Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #E2DDD5;border-radius:18px;overflow:hidden">
    <tr><td style="background:#0D6E4B;padding:22px 28px;font-size:22px;font-weight:800;color:#ffffff;border-bottom:4px solid #C8952A">Aso<span style="color:#E8B852">Link</span></td></tr>
    <tr><td style="padding:30px 28px">
      <h1 style="margin:0 0 14px;font-size:23px;line-height:1.3;color:#1A1714">${title}</h1>
      ${body}
    </td></tr>
    <tr><td align="center" style="background:#FAF9F5;border-top:1px solid #EFECE6;padding:20px 28px;font-size:12px;line-height:1.7;color:#8A837D">
      AsoLink · Lagos, Nigeria<br>
      <a href="mailto:hello@asolink.ng" style="color:#0D6E4B">hello@asolink.ng</a> · <a href="${APP_URL}" style="color:#0D6E4B">Visit AsoLink</a>
    </td></tr>
  </table>
</td></tr></table></body></html>`;

// ── Guest emails ──────────────────────────────────────────
export async function emailGuestOrderConfirmed(o: {
  to?: string; guestName: string; eventTitle: string; size: string; amountNaira: number;
  orderId: string; pickupAddress: string; deadline: string; deliveryType: string;
}) {
  if (!o.to) return { success: false, error: "No email" };
  const date = new Date(o.deadline).toLocaleDateString("en-NG", {
    day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos",
  });
  return sendEmail(o.to, `Payment Confirmed — ${o.eventTitle} Aso-Ebi ✅`, wrap("Payment confirmed 🎉",
    p(`Hi ${bold(o.guestName)}, we've received your payment. Keep this email as your receipt.`) +
    amount("Amount paid", o.amountNaira) +
    details([
      ["Event", o.eventTitle],
      ["Size", o.size],
      ["Collection", o.deliveryType === "delivery" ? "Home delivery" : `Pickup at ${o.pickupAddress}`],
      ["Deadline", date],
      ["Order ID", shortId(o.orderId)],
    ]) +
    button("Track your order", `${APP_URL}/order/${o.orderId}`) +
    `<p style="text-align:center;margin:14px 0 0"><a href="${APP_URL}/order/${o.orderId}/receipt" style="font-size:13px;color:#0D6E4B">View printable receipt</a></p>` +
    small(`When your fabric arrives, tap "I have received my fabric" on your order page. We'll email you a code to confirm.`)));
}

export async function emailGuestReceiptOTP(o: { to: string; guestName: string; eventTitle: string; otp: string; orderId: string }) {
  return sendEmail(o.to, `Your delivery confirmation code — ${o.eventTitle}`, wrap("Confirm you got your fabric",
    p(`Hi ${bold(o.guestName)}, enter this code to confirm you received your ${bold(o.eventTitle)} Aso-Ebi.`) +
    code(o.otp) +
    notice("Valid for <strong>10 minutes</strong>. Don't share it: entering it releases payment to the host.") +
    button("Go to order page", `${APP_URL}/order/${o.orderId}`) +
    small("If you didn't request this, ignore this email.")));
}

export async function emailGuestDisputeUpdate(o: { to?: string; guestName: string; resolution: "refund" | "release"; orderId: string }) {
  if (!o.to) return { success: false, error: "No email" };
  const title = o.resolution === "refund" ? "Dispute resolved in your favour" : "Dispute closed";
  return sendEmail(o.to, `${title} — Order ${shortId(o.orderId)}`, wrap(title,
    p(`Hi ${bold(o.guestName)},`) +
    p(o.resolution === "refund"
      ? "We've started a refund to your original payment method. Please allow 3–5 business days."
      : "After review, we found the fabric was delivered, so the funds have been released to the host.") +
    button("View order", `${APP_URL}/order/${o.orderId}`)));
}

export async function emailGuestDispatched(o: {
  to: string; guestName: string; eventTitle: string; size: string;
  orderId: string; deliveryType: string; trackingInfo?: string;
}) {
  const delivery = o.deliveryType === "delivery";
  const rows: Array<[string, string]> = [["Size", o.size], ["Method", delivery ? "Home delivery" : "Ready for pickup"]];
  if (o.trackingInfo) rows.push(["Tracking", o.trackingInfo]);
  return sendEmail(o.to, `Your fabric is ${delivery ? "on the way" : "ready"} — ${o.eventTitle} 📦`, wrap(
    delivery ? "Your fabric is on the way 📦" : "Your fabric is ready 📦",
    p(`Hi ${bold(o.guestName)}, here's an update on your ${bold(o.eventTitle)} Aso-Ebi.`) +
    details(rows) +
    p("Once you have it, confirm receipt below. This releases payment to the host.") +
    button("I have received my fabric", `${APP_URL}/order/${o.orderId}`) +
    small("We'll email you a 6-digit code to confirm.")));
}

export async function emailGuestFindOrderOTP(o: { to: string; otp: string; orderCount?: number }) {
  const found = o.orderCount
    ? `We found <strong>${o.orderCount} order${o.orderCount === 1 ? "" : "s"}</strong> linked to this email. `
    : "";
  return sendEmail(o.to, "Your AsoLink order lookup code", wrap("Find your orders",
    p(`${found}Enter this code on AsoLink to view your order history.`) +
    code(o.otp) +
    notice("Valid for <strong>10 minutes</strong>. Don't share it with anyone.") +
    small("If you didn't request this, you can ignore this email.")));
}

// ── Host emails ───────────────────────────────────────────
export async function emailHostKYCApproved(o: { to: string; hostName: string }) {
  return sendEmail(o.to, "Identity Verified — You can now receive payouts ✅", wrap("You're verified ✅",
    p(`Hi ${bold(o.hostName)}, you can now request payouts to your bank account.`) +
    button("Go to dashboard", `${APP_URL}/dashboard`)));
}

export async function emailHostKYCRejected(o: { to: string; hostName: string; reason?: string }) {
  return sendEmail(o.to, "Identity Verification — Action Required", wrap("Verification needs attention",
    p(`Hi ${bold(o.hostName)}, we couldn't verify your identity with the details provided.`) +
    (o.reason ? notice(`<strong>Reason:</strong> ${esc(o.reason)}`) : "") +
    p("Please check your BVN and bank details, then resubmit.") +
    button("Update details", `${APP_URL}/dashboard/verify`)));
}

export async function emailHostNewOrder(o: {
  to: string; hostName: string; guestName: string; size: string;
  amountNaira: number; eventTitle: string; eventId: string;
}) {
  return sendEmail(o.to, `New order — ${o.guestName} paid for ${o.eventTitle} 🎊`, wrap("New order received 🎊",
    p(`Hi ${bold(o.hostName)}, someone just paid for your event.`) +
    amount("Amount paid", o.amountNaira) +
    details([["Guest", o.guestName], ["Event", o.eventTitle], ["Size", o.size]]) +
    button("View on dashboard", `${APP_URL}/dashboard/events/${o.eventId}`)));
}

export async function emailHostPayoutSent(o: {
  to: string; hostName: string; amountNaira: number; bankName: string;
  accountNumber: string; reference: string; newBalanceNaira: number;
}) {
  return sendEmail(o.to, `Payout sent — ${naira(o.amountNaira)} is on its way 💸`, wrap("Your payout is on the way 💸",
    p(`Hi ${bold(o.hostName)}, we've sent a transfer to your bank account.`) +
    amount("Payout", o.amountNaira) +
    details([
      ["Bank", o.bankName],
      ["Account", `****${o.accountNumber.slice(-4)}`],
      ["Reference", o.reference],
      ["Balance left", naira(o.newBalanceNaira)],
    ]) +
    button("View dashboard", `${APP_URL}/dashboard`) +
    small("If it hasn't arrived after 2 hours, contact your bank with the reference.")));
}

export async function emailHostEventCreated(o: { to: string; hostName: string; eventTitle: string; shareUrl: string }) {
  return sendEmail(o.to, `Your event is live — ${o.eventTitle} 🎉`, wrap("Your event is live 🎉",
    p(`Hi ${bold(o.hostName)}, ${bold(o.eventTitle)} is ready to share with your guests.`) +
    linkBox(o.shareUrl) +
    button("Preview event page", o.shareUrl)));
}

export async function emailHostEventStatusChanged(o: {
  to: string; hostName: string; eventTitle: string; newStatus: "closed" | "active"; shareUrl: string;
}) {
  const closed = o.newStatus === "closed";
  return sendEmail(
    o.to,
    closed ? `Event closed — ${o.eventTitle}` : `Event reopened — ${o.eventTitle} is live again 🎉`,
    wrap(closed ? "Event closed" : "Your event is live again 🎉",
      p(`Hi ${bold(o.hostName)}, ${bold(o.eventTitle)} ${closed ? "is closed to new orders. Paid orders are unaffected." : "is accepting orders again."}`) +
      (closed
        ? button("Go to dashboard", `${APP_URL}/dashboard`)
        : linkBox(o.shareUrl) + button("View event page", o.shareUrl))));
}

export async function emailHostFundsReleased(o: {
  to: string; hostName: string; guestName: string; eventTitle: string;
  amountNaira: number; newWithdrawableNaira: number;
}) {
  return sendEmail(o.to, `Funds released — ${o.guestName} confirmed receipt ✅`, wrap("Funds released 💰",
    p(`Hi ${bold(o.hostName)}, ${bold(o.guestName)} confirmed receiving their ${bold(o.eventTitle)} Aso-Ebi.`) +
    amount("Amount released", o.amountNaira) +
    details([["Withdrawable balance", naira(o.newWithdrawableNaira)]]) +
    button("Request payout", `${APP_URL}/dashboard`) +
    small("Minimum payout is ₦5,000, sent to your verified bank account.")));
}

// ── Admin emails ──────────────────────────────────────────
export async function emailAdminNewKYC(o: { hostName: string; hostEmail: string }) {
  const to = process.env.ADMIN_EMAIL;
  if (!to) return { success: false, error: "ADMIN_EMAIL not set" };
  return sendEmail(to, `KYC Pending — ${o.hostName}`, wrap("New KYC submission",
    details([["Host", o.hostName], ["Email", o.hostEmail]]) +
    button("Review in Admin Panel", `${APP_URL}/admin`)));
}

export async function emailAdminNewDispute(o: { guestName: string; eventTitle: string; orderId: string; amount: number }) {
  const to = process.env.ADMIN_EMAIL;
  if (!to) return { success: false, error: "ADMIN_EMAIL not set" };
  return sendEmail(to, `New Dispute — ${o.eventTitle}`, wrap("New dispute raised",
    details([
      ["Order", shortId(o.orderId)],
      ["Guest", o.guestName],
      ["Event", o.eventTitle],
      ["Amount", naira(o.amount / 100)],
    ]) +
    button("Resolve in Admin Panel", `${APP_URL}/admin`)));
}