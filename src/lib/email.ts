// ============================================================
// AsoLink – Email Service (Resend)
//
// NOTIFICATION RESPONSIBILITY (email is the primary channel):
//   Guest  ← order confirmed, receipt OTP, dispute update
//   Host   ← new order, payout sent, KYC approved/rejected,
//            event created
//   Admin  ← new KYC pending, new dispute
//
// SMS (termii.ts) handles ONE thing only:
//   Guest  ← order link SMS immediately after payment
//
// NEVER expose RESEND_API_KEY to the browser.
// ============================================================

const RESEND_BASE = "https://api.resend.com";
// Use your verified domain sender in production.
// In Resend test mode "onboarding@resend.dev" works for any recipient.
const FROM = process.env.EMAIL_FROM ?? "onboarding@resend.dev";
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://asolink.vercel.app";

function getResendKey(): string {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not set");
  return key;
}

async function sendEmail({
  to,
  subject,
  html,
}: {
  to: string;
  subject: string;
  html: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch(`${RESEND_BASE}/emails`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${getResendKey()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: FROM, to, subject, html }),
    });

    if (!res.ok) {
      const err = await res.text();
      console.error("[email] Resend error:", err);
      return { success: false, error: err };
    }
    return { success: true };
  } catch (err) {
    console.error("[email] Network error:", err);
    return { success: false, error: String(err) };
  }
}

// ── Shared HTML wrapper ───────────────────────────────────
function wrap(body: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{font-family:'Helvetica Neue',Arial,sans-serif;background:#FAFAF8;margin:0;padding:20px}
  .card{max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #E2DDD5}
  .header{background:#0D6E4B;padding:24px 32px}
  .logo{font-size:22px;font-weight:800;color:#fff}
  .logo span{color:#C8952A}
  .body{padding:32px}
  .btn{display:inline-block;background:#0D6E4B;color:#fff!important;text-decoration:none;padding:14px 28px;border-radius:12px;font-weight:600;font-size:15px;margin:16px 0}
  .btn-outline{display:inline-block;border:2px solid #0D6E4B;color:#0D6E4B!important;text-decoration:none;padding:12px 26px;border-radius:12px;font-weight:600;font-size:15px;margin:16px 0}
  .info-row{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #F3F2EE;font-size:14px}
  .info-label{color:#6B6560}
  .info-value{font-weight:600;color:#1A1714}
  .amount{font-size:32px;font-weight:800;color:#0D6E4B;margin:16px 0}
  .otp-box{background:#F3F2EE;border-radius:12px;padding:20px;text-align:center;margin:20px 0;letter-spacing:8px;font-size:36px;font-weight:800;color:#0D6E4B;font-family:monospace}
  .footer{background:#F3F2EE;padding:20px 32px;font-size:12px;color:#6B6560;text-align:center}
  h2{font-size:22px;color:#1A1714;margin:0 0 8px}
  p{font-size:15px;color:#6B6560;line-height:1.6;margin:8px 0}
  .warning{background:#FFF8E7;border:1px solid #F5C94E;border-radius:8px;padding:12px 16px;font-size:13px;color:#7A5C00;margin:12px 0}
</style></head><body>
<div class="card">
  <div class="header"><div class="logo">Aso<span>Link</span></div></div>
  <div class="body">${body}</div>
  <div class="footer">
    AsoLink · Lagos, Nigeria · <a href="mailto:hello@asolink.ng" style="color:#0D6E4B">hello@asolink.ng</a><br>
    <a href="${APP_URL}" style="color:#0D6E4B">asolink.vercel.app</a>
  </div>
</div></body></html>`;
}

// ── Guest: Order Confirmed ────────────────────────────────
export async function emailGuestOrderConfirmed({
  to,
  guestName,
  eventTitle,
  size,
  amountNaira,
  orderId,
  pickupAddress,
  deadline,
  deliveryType,
}: {
  to?: string;
  guestName: string;
  eventTitle: string;
  size: string;
  amountNaira: number;
  orderId: string;
  pickupAddress: string;
  deadline: string;
  deliveryType: string;
}) {
  if (!to) return { success: false, error: "No email" };

  const orderUrl = `${APP_URL}/order/${orderId}`;
  const receiptUrl = `${APP_URL}/order/${orderId}/receipt`;
  const deadlineDate = new Date(deadline).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return sendEmail({
    to,
    subject: `Payment Confirmed — ${eventTitle} Aso-Ebi ✅`,
    html: wrap(`
      <h2>Payment confirmed! 🎉</h2>
      <p>Hi <strong>${guestName}</strong>, your payment has been received. Save this email — it's your receipt.</p>
      <div class="amount">₦${amountNaira.toLocaleString()}</div>
      <div class="info-row"><span class="info-label">Event</span><span class="info-value">${eventTitle}</span></div>
      <div class="info-row"><span class="info-label">Size</span><span class="info-value">${size}</span></div>
      <div class="info-row"><span class="info-label">Collection</span><span class="info-value">${deliveryType === "delivery" ? "Home delivery" : `Pickup — ${pickupAddress}`}</span></div>
      <div class="info-row"><span class="info-label">Deadline</span><span class="info-value">${deadlineDate}</span></div>
      <div class="info-row"><span class="info-label">Order ID</span><span class="info-value">#${orderId.slice(0, 8).toUpperCase()}</span></div>
      <a href="${orderUrl}" class="btn">Track your order →</a>
      <p style="margin-top:8px"><a href="${receiptUrl}" style="color:#0D6E4B;font-size:13px">🧾 View printable receipt</a></p>
      <p style="font-size:13px;color:#6B6560;margin-top:16px">When you receive your fabric, use the "I have received my fabric" button on your order page. You'll get a verification code by email to confirm delivery.</p>
    `),
  });
}

// ── Guest: Receipt Confirmation OTP ──────────────────────
// Sent when guest clicks "I have received my fabric" on their order page.
// They enter this code to confirm delivery and release funds to the host.
export async function emailGuestReceiptOTP({
  to,
  guestName,
  eventTitle,
  otp,
  orderId,
}: {
  to: string;
  guestName: string;
  eventTitle: string;
  otp: string;
  orderId: string;
}) {
  const orderUrl = `${APP_URL}/order/${orderId}`;

  return sendEmail({
    to,
    subject: `Your delivery confirmation code — ${eventTitle}`,
    html: wrap(`
      <h2>Confirm you received your fabric</h2>
      <p>Hi <strong>${guestName}</strong>, enter this code on your order page to confirm you've received your <strong>${eventTitle}</strong> Aso-Ebi.</p>
      <div class="otp-box">${otp}</div>
      <div class="warning">⚠️ This code is valid for <strong>10 minutes</strong>. Do not share it with anyone — entering it releases payment to the host.</div>
      <a href="${orderUrl}" class="btn">Go to order page →</a>
      <p style="font-size:13px;color:#6B6560">If you did not request this, ignore this email. Your funds are safe.</p>
    `),
  });
}

// ── Host: KYC Approved ────────────────────────────────────
export async function emailHostKYCApproved({
  to,
  hostName,
}: {
  to: string;
  hostName: string;
}) {
  return sendEmail({
    to,
    subject: "Identity Verified — You can now receive payouts ✅",
    html: wrap(`
      <h2>You're verified, ${hostName}!</h2>
      <p>Your identity has been successfully verified. You can now create events and request payouts directly to your bank account.</p>
      <a href="${APP_URL}/create-event" class="btn">Create your first event →</a>
    `),
  });
}

// ── Host: KYC Rejected ────────────────────────────────────
export async function emailHostKYCRejected({
  to,
  hostName,
  reason,
}: {
  to: string;
  hostName: string;
  reason?: string;
}) {
  return sendEmail({
    to,
    subject: "Identity Verification — Action Required",
    html: wrap(`
      <h2>Verification needs attention</h2>
      <p>Hi <strong>${hostName}</strong>, we couldn't verify your identity with the details provided.</p>
      ${reason ? `<p><strong>Reason:</strong> ${reason}</p>` : ""}
      <p>Please update your BVN or bank account details and resubmit.</p>
      <a href="${APP_URL}/onboarding" class="btn">Update details →</a>
    `),
  });
}

// ── Host: New Order ───────────────────────────────────────
export async function emailHostNewOrder({
  to,
  hostName,
  guestName,
  size,
  amountNaira,
  eventTitle,
  eventId,
}: {
  to: string;
  hostName: string;
  guestName: string;
  size: string;
  amountNaira: number;
  eventTitle: string;
  eventId: string;
}) {
  return sendEmail({
    to,
    subject: `New order — ${guestName} paid for ${eventTitle} 🎊`,
    html: wrap(`
      <h2>New order received!</h2>
      <p>Hi <strong>${hostName}</strong>, someone just paid for your event.</p>
      <div class="info-row"><span class="info-label">Guest</span><span class="info-value">${guestName}</span></div>
      <div class="info-row"><span class="info-label">Size</span><span class="info-value">${size}</span></div>
      <div class="info-row"><span class="info-label">Amount</span><span class="info-value">₦${amountNaira.toLocaleString()}</span></div>
      <a href="${APP_URL}/dashboard/events/${eventId}" class="btn">View on dashboard →</a>
    `),
  });
}

// ── Host: Payout Sent ─────────────────────────────────────
// Sent when transfer.success fires from Paystack webhook.
export async function emailHostPayoutSent({
  to,
  hostName,
  amountNaira,
  bankName,
  accountNumber,
  reference,
  newBalanceNaira,
}: {
  to: string;
  hostName: string;
  amountNaira: number;
  bankName: string;
  accountNumber: string;
  reference: string;
  newBalanceNaira: number;
}) {
  // Mask account number: only show last 4 digits
  const maskedAccount = `****${accountNumber.slice(-4)}`;

  return sendEmail({
    to,
    subject: `Payout sent — ₦${amountNaira.toLocaleString()} is on its way 💸`,
    html: wrap(`
      <h2>Your payout is on the way!</h2>
      <p>Hi <strong>${hostName}</strong>, we've sent a transfer to your bank account.</p>
      <div class="amount">₦${amountNaira.toLocaleString()}</div>
      <div class="info-row"><span class="info-label">Bank</span><span class="info-value">${bankName}</span></div>
      <div class="info-row"><span class="info-label">Account</span><span class="info-value">${maskedAccount}</span></div>
      <div class="info-row"><span class="info-label">Reference</span><span class="info-value">${reference}</span></div>
      <div class="info-row"><span class="info-label">Remaining balance</span><span class="info-value">₦${newBalanceNaira.toLocaleString()}</span></div>
      <p style="font-size:13px;color:#6B6560;margin-top:16px">Transfers typically arrive within minutes. If you don't see it after 2 hours, contact your bank with the reference above.</p>
      <a href="${APP_URL}/dashboard" class="btn-outline">View dashboard →</a>
    `),
  });
}

// ── Host: Event Created ───────────────────────────────────
export async function emailHostEventCreated({
  to,
  hostName,
  eventTitle,
  shareUrl,
}: {
  to: string;
  hostName: string;
  eventTitle: string;
  shareUrl: string;
}) {
  return sendEmail({
    to,
    subject: `Your event is live — ${eventTitle} 🎉`,
    html: wrap(`
      <h2>Your event is live!</h2>
      <p>Hi <strong>${hostName}</strong>, your Aso-Ebi event <strong>${eventTitle}</strong> is ready to share.</p>
      <div style="background:#F3F2EE;border-radius:12px;padding:16px;font-family:monospace;font-size:13px;word-break:break-all;margin:16px 0">${shareUrl}</div>
      <a href="${shareUrl}" class="btn">Preview event page →</a>
      <p style="font-size:13px;color:#6B6560">Share this link with your guests on WhatsApp, Instagram, or anywhere.</p>
    `),
  });
}

// ── Host: Event Status Changed (closed / reopened) ───────
// Sent when host closes or reopens their event from the dashboard.
export async function emailHostEventStatusChanged({
  to,
  hostName,
  eventTitle,
  newStatus,
  shareUrl,
}: {
  to: string;
  hostName: string;
  eventTitle: string;
  newStatus: "closed" | "active";
  shareUrl: string;
}) {
  const isClosed = newStatus === "closed";

  return sendEmail({
    to,
    subject: isClosed
      ? `Event closed — ${eventTitle}`
      : `Event reopened — ${eventTitle} is live again 🎉`,
    html: wrap(`
      <h2>${isClosed ? "Event closed" : "Event is live again! 🎉"}</h2>
      <p>Hi <strong>${hostName}</strong>, your event <strong>${eventTitle}</strong> has been
      ${isClosed ? "closed and is no longer accepting orders." : "reopened and is now accepting orders again."}</p>
      ${isClosed
        ? `<p>Existing paid orders are unaffected. You can reopen the event from your dashboard if needed.</p>
           <a href="${process.env.NEXT_PUBLIC_APP_URL ?? ""}/dashboard" class="btn-outline">Go to dashboard →</a>`
        : `<p>Share the link below with your guests.</p>
           <div style="background:#F3F2EE;border-radius:12px;padding:16px;font-family:monospace;font-size:13px;word-break:break-all;margin:16px 0">${shareUrl}</div>
           <a href="${shareUrl}" class="btn">View event page →</a>`
      }
    `),
  });
}

// ── Admin: New KYC Pending ────────────────────────────────
export async function emailAdminNewKYC({
  hostName,
  hostEmail,
}: {
  hostName: string;
  hostEmail: string;
}) {
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!adminEmail) return { success: false, error: "ADMIN_EMAIL not set" };

  return sendEmail({
    to: adminEmail,
    subject: `KYC Pending — ${hostName}`,
    html: wrap(`
      <h2>New KYC submission</h2>
      <div class="info-row"><span class="info-label">Host</span><span class="info-value">${hostName}</span></div>
      <div class="info-row"><span class="info-label">Email</span><span class="info-value">${hostEmail}</span></div>
      <a href="${APP_URL}/admin" class="btn">Review in Admin Panel →</a>
    `),
  });
}

// ── Guest: Dispute Update ─────────────────────────────────
export async function emailGuestDisputeUpdate({
  to,
  guestName,
  resolution,
  orderId,
}: {
  to?: string;
  guestName: string;
  resolution: "refund" | "release";
  orderId: string;
}) {
  if (!to) return { success: false, error: "No email" };
  const isRefund = resolution === "refund";

  return sendEmail({
    to,
    subject: `Dispute ${isRefund ? "resolved in your favour" : "closed"} — Order #${orderId.slice(0, 8).toUpperCase()}`,
    html: wrap(`
      <h2>Dispute ${isRefund ? "resolved in your favour" : "closed"}</h2>
      <p>Hi <strong>${guestName}</strong>,</p>
      ${
        isRefund
          ? `<p>After reviewing your dispute, we have initiated a <strong>refund</strong> to your original payment method. Please allow 3–5 business days.</p>`
          : `<p>After reviewing your dispute, we have determined the fabric was delivered and funds have been released to the host.</p>`
      }
      <a href="${APP_URL}/order/${orderId}" class="btn">View order →</a>
    `),
  });
}

// ── Admin: New Dispute ────────────────────────────────────
export async function emailAdminNewDispute({
  guestName,
  eventTitle,
  orderId,
  amount,
}: {
  guestName: string;
  eventTitle: string;
  orderId: string;
  amount: number;
}) {
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!adminEmail) return { success: false, error: "ADMIN_EMAIL not set" };

  return sendEmail({
    to: adminEmail,
    subject: `New Dispute — ${eventTitle}`,
    html: wrap(`
      <h2>New dispute raised</h2>
      <div class="info-row"><span class="info-label">Order</span><span class="info-value">#${orderId.slice(0, 8).toUpperCase()}</span></div>
      <div class="info-row"><span class="info-label">Guest</span><span class="info-value">${guestName}</span></div>
      <div class="info-row"><span class="info-label">Event</span><span class="info-value">${eventTitle}</span></div>
      <div class="info-row"><span class="info-label">Amount</span><span class="info-value">₦${(amount / 100).toLocaleString()}</span></div>
      <a href="${APP_URL}/admin" class="btn">Resolve in Admin Panel →</a>
    `),
  });
}

// ── Guest: Fabric Dispatched ──────────────────────────────
// Sent when host marks an order as dispatched (fabric sent).
// Guest can then click "I received my fabric" to trigger OTP flow.
export async function emailGuestDispatched({
  to,
  guestName,
  eventTitle,
  size,
  orderId,
  deliveryType,
  trackingInfo,
}: {
  to: string;
  guestName: string;
  eventTitle: string;
  size: string;
  orderId: string;
  deliveryType: string;
  trackingInfo?: string;
}) {
  const orderUrl = `${APP_URL}/order/${orderId}`;

  return sendEmail({
    to,
    subject: `Your fabric is on the way — ${eventTitle} 📦`,
    html: wrap(`
      <h2>Your fabric has been sent! 📦</h2>
      <p>Hi <strong>${guestName}</strong>, your <strong>${eventTitle}</strong> Aso-Ebi is on its way to you.</p>
      <div class="info-row"><span class="info-label">Size</span><span class="info-value">${size}</span></div>
      <div class="info-row"><span class="info-label">Method</span><span class="info-value">${deliveryType === "delivery" ? "Home delivery" : "Ready for pickup"}</span></div>
      ${trackingInfo ? `<div class="info-row"><span class="info-label">Tracking info</span><span class="info-value">${trackingInfo}</span></div>` : ""}
      <p style="margin-top:16px">Once you have your fabric, tap the button below and confirm receipt. This releases payment to the host.</p>
      <a href="${orderUrl}" class="btn">I have received my fabric →</a>
      <p style="font-size:13px;color:#6B6560;margin-top:8px">You'll receive a 6-digit verification code by email to confirm delivery.</p>
    `),
  });
}

// ── Guest: Find-Order OTP ─────────────────────────────────
// Sent when a guest enters their email on /find-order.
// They enter this OTP to prove ownership, then see all their orders.
// Uses the same hashed-OTP pattern as receipt confirmation.
export async function emailGuestFindOrderOTP({
  to,
  otp,
  orderCount,
}: {
  to: string;
  otp: string;
  orderCount?: number;
}) {
  const countText = orderCount
    ? `We found <strong>${orderCount} order${orderCount === 1 ? "" : "s"}</strong> linked to this email.`
    : "Enter the code below to view your orders.";

  return sendEmail({
    to,
    subject: "Your AsoLink order lookup code",
    html: wrap(`
      <h2>Find your orders 🔍</h2>
      <p>${countText}</p>
      <p>Enter this code on the AsoLink page to view your order history:</p>
      <div class="otp-box">${otp}</div>
      <div class="warning">⚠️ This code is valid for <strong>10 minutes</strong>. Do not share it with anyone.</div>
      <p style="font-size:13px;color:#6B6560;margin-top:16px">If you didn't request this, you can safely ignore this email.</p>
    `),
  });
}

// ── Host: Funds Released (guest confirmed receipt) ────────
// Sent after guest enters the OTP and confirms delivery.
// At this point pending_earnings → total_earnings (withdrawable).
export async function emailHostFundsReleased({
  to,
  hostName,
  guestName,
  eventTitle,
  amountNaira,
  newWithdrawableNaira,
}: {
  to: string;
  hostName: string;
  guestName: string;
  eventTitle: string;
  amountNaira: number;
  newWithdrawableNaira: number;
}) {
  return sendEmail({
    to,
    subject: `Funds released — ${guestName} confirmed receipt ✅`,
    html: wrap(`
      <h2>Funds released to your balance! 💰</h2>
      <p>Hi <strong>${hostName}</strong>, <strong>${guestName}</strong> has confirmed they received their <strong>${eventTitle}</strong> Aso-Ebi.</p>
      <div class="info-row"><span class="info-label">Amount released</span><span class="info-value">₦${amountNaira.toLocaleString()}</span></div>
      <div class="info-row"><span class="info-label">Withdrawable balance</span><span class="info-value">₦${newWithdrawableNaira.toLocaleString()}</span></div>
      <a href="${APP_URL}/dashboard" class="btn">Request payout →</a>
      <p style="font-size:13px;color:#6B6560;margin-top:8px">Minimum payout is ₦5,000. Funds are transferred to your verified bank account.</p>
    `),
  });
}