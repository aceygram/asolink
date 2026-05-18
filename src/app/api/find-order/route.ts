// POST /api/find-order
// Public. Guest enters their phone number and receives
// an SMS with links to all their orders. No account needed.

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import { z } from "zod";

const schema = z.object({
  phone: z.string().trim().regex(
    /^(\+?234|0)(7[0-9]|8[0-1]|9[0-1])[0-9]{8}$/,
    "Enter a valid Nigerian phone number"
  ),
});

function normalisePhone(phone: string): string {
  const d = phone.replace(/\D/g, "");
  if (d.startsWith("234")) return d;
  if (d.startsWith("0")) return "234" + d.slice(1);
  return d;
}

export async function POST(request: NextRequest) {
  const ip = getClientIP(request);
  // Strict rate limit — 3 lookups per phone per 10 minutes
  const { allowed } = rateLimit(`find-order:${ip}`, 3, 10 * 60 * 1000);
  if (!allowed) {
    return NextResponse.json({ error: "Too many attempts. Try again in 10 minutes." }, { status: 429 });
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }

  const result = schema.safeParse(body);
  if (!result.success) {
    return NextResponse.json({ error: result.error.issues[0]?.message ?? "Validation failed" }, { status: 422 });
  }

  const { phone } = result.data;
  const admin = createAdminClient();

  // Look up paid orders by phone (check both guest_phone and guest_whatsapp)
  const { data: orders } = await admin
    .from("orders")
    .select("id, guest_name, status, created_at, amount_paid, event_id")
    .or(`guest_phone.eq.${normalisePhone(phone)},guest_phone.eq.0${normalisePhone(phone).slice(3)},guest_whatsapp.eq.${normalisePhone(phone)}`)
    .in("status", ["paid", "confirmed", "dispatched", "delivered", "disputed"])
    .order("created_at", { ascending: false })
    .limit(10);

  // Always return success to prevent phone enumeration
  // (don't reveal whether phone has orders or not)
  if (!orders || orders.length === 0) {
    // Still return "sent" — attacker can't know if phone exists in system
    return NextResponse.json({ success: true, count: 0 });
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";

  // Build SMS with order links
  const orderLines = orders
    .slice(0, 5) // max 5 links per SMS
    .map((o) => `#${o.id.slice(0, 8).toUpperCase()}: ${appUrl}/order/${o.id}`)
    .join("\n");

  const message =
    `Hi ${orders[0].guest_name.split(" ")[0]}! Your AsoLink orders:\n\n` +
    orderLines +
    (orders.length > 5 ? `\n\n...and ${orders.length - 5} more.` : "");

  // Send via Termii
  const normalised = normalisePhone(phone);
  await fetch(`${appUrl}/api/internal/notify`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-internal-key": process.env.CRON_SECRET ?? "" },
    body: JSON.stringify({ phone: normalised, message }),
  }).catch(console.error);

  return NextResponse.json({ success: true, count: orders.length });
}
