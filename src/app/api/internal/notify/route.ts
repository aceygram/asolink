// Internal SMS endpoint - only callable server-to-server with CRON_SECRET
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const schema = z.object({ phone: z.string(), message: z.string().max(500) });

export async function POST(request: NextRequest) {
  const key = request.headers.get("x-internal-key");
  if (!key || key !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const result = schema.safeParse(body);
  if (!result.success) return NextResponse.json({ error: "Invalid" }, { status: 422 });

  const { phone, message } = result.data;
  const key2 = process.env.TERMII_API_KEY;
  if (!key2) return NextResponse.json({ success: false, error: "Termii not configured" });

  const digits = phone.replace(/\D/g, "");
  const normalised = digits.startsWith("234") ? digits : digits.startsWith("0") ? "234" + digits.slice(1) : digits;

  const res = await fetch("https://v3.api.termii.com/api/sms/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: key2,
      to: normalised,
      from: process.env.TERMII_SENDER_ID || "N-Alert",
      sms: message,
      type: "plain",
      channel: "generic",
    }),
  });

  return NextResponse.json({ success: res.ok });
}
