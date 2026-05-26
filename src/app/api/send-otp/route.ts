import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import crypto from "crypto";
import { z } from "zod";

const schema = z.object({ order_id: z.string().uuid() });

async function sendOtpByEmail(
  to: string,
  otp: string,
  guestName: string
): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.warn("[send-otp] RESEND_API_KEY not set — falling back to SMS");
    return false;
  }

  const firstName = guestName.split(" ")[0];
  const html = `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#f9f9f7;padding:20px">
    <div style="max-width:480px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e2ddd5">
      <div style="background:#0D6E4B;padding:24px 32px">
        <span style="font-size:20px;font-weight:800;color:#fff">Aso<span style="color:#C8952A">Link</span></span>
      </div>
      <div style="padding:32px">
        <h2 style="font-size:20px;color:#1a1714;margin:0 0 8px">Confirm fabric receipt</h2>
        <p style="color:#6b6560;font-size:15px;margin:0 0 24px">
          Hi ${firstName}, enter this code on the order page to confirm you received your Aso-Ebi:
        </p>
        <div style="background:#f3f2ee;border-radius:12px;padding:20px;text-align:center;margin:0 0 24px">
          <span style="font-size:40px;font-weight:800;letter-spacing:10px;color:#0D6E4B;font-family:monospace">${otp}</span>
        </div>
        <p style="color:#6b6560;font-size:13px;margin:0">
          This code expires in <strong>10 minutes</strong>. Do not share it with anyone.
        </p>
      </div>
      <div style="background:#f3f2ee;padding:16px 32px;font-size:12px;color:#6b6560;text-align:center">
        AsoLink &middot; <a href="mailto:hello@asolink.ng" style="color:#0D6E4B">hello@asolink.ng</a>
      </div>
    </div>
  </body></html>`;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "AsoLink <notifications@asolink.ng>",
        to,
        subject: `${otp} — Your AsoLink confirmation code`,
        html,
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      console.error("[send-otp] Resend failed:", err.slice(0, 200));
      return false;
    }

    console.log(`[send-otp] OTP emailed to ${to}`);
    return true;
  } catch (err) {
    console.error("[send-otp] Resend network error:", err);
    return false;
  }
}

async function sendOtpBySms(phone: string, otp: string): Promise<boolean> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  try {
    const res = await fetch(`${appUrl}/api/internal/notify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-key": process.env.CRON_SECRET ?? "",
      },
      body: JSON.stringify({
        phone,
        message: `Your AsoLink confirmation code is ${otp}. Valid for 10 minutes. Do not share.`,
      }),
    });
    return res.ok;
  } catch (err) {
    console.error("[send-otp] SMS fallback failed:", err);
    return false;
  }
}

export async function POST(request: NextRequest) {
  const ip = getClientIP(request);
  const { allowed } = rateLimit(`send-otp:${ip}`, 5, 10 * 60 * 1000);
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait 10 minutes before trying again." },
      { status: 429 }
    );
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const result = schema.safeParse(body);
  if (!result.success) return NextResponse.json({ error: "Invalid order ID" }, { status: 422 });

  const { order_id } = result.data;
  const admin = createAdminClient();

  const { data: order } = await admin
    .from("orders")
    .select("id, guest_name, guest_phone, guest_email, status")
    .eq("id", order_id)
    .single();

  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  if (order.status !== "dispatched") {
    return NextResponse.json(
      { error: "Order cannot be confirmed at this stage" },
      { status: 400 }
    );
  }

  const { allowed: orderAllowed } = rateLimit(`send-otp-order:${order_id}`, 5, 10 * 60 * 1000);
  if (!orderAllowed) {
    return NextResponse.json(
      { error: "Too many attempts for this order. Please wait 10 minutes." },
      { status: 429 }
    );
  }

  // Generate and store OTP
  const otp = String(crypto.randomInt(100000, 999999));
  const otpHash = crypto.createHash("sha256").update(otp).digest("hex");
  const phoneHash = crypto.createHash("sha256").update(order.guest_phone).digest("hex");

  await admin.from("otps").insert({
    phone_hash: phoneHash,
    otp_hash: otpHash,
    order_id,
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  });

  const hasEmail =
    typeof order.guest_email === "string" &&
    order.guest_email.includes("@") &&
    !order.guest_email.includes("@orders.asolink.ng");

  if (hasEmail) {
    const sent = await sendOtpByEmail(order.guest_email!, otp, order.guest_name);
    if (sent) {
      const hint = order.guest_email!.replace(/(.{2}).+(@.+)/, "$1***$2");
      return NextResponse.json({ success: true, method: "email", hint });
    }
  }

  // Fallback to SMS
  await sendOtpBySms(order.guest_phone, otp);
  return NextResponse.json({ success: true, method: "sms" });
}

