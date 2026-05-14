// ============================================================
// GET /api/verify-payment?reference=
// Polled by the frontend to check payment status.
// Does NOT trigger processing — that's the webhook's job.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { rateLimit, getClientIP } from "@/lib/rate-limit";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const reference = searchParams.get("reference")?.trim();

  if (!reference) {
    return NextResponse.json({ error: "Missing reference" }, { status: 400 });
  }

  // Sanitise: only allow expected reference characters
  if (!/^[A-Z0-9-]+$/.test(reference) || reference.length > 60) {
    return NextResponse.json({ error: "Invalid reference" }, { status: 400 });
  }

  // Rate limit: 30 polls per IP per minute
  const ip = getClientIP(request);
  const { allowed } = rateLimit(`verify-payment:${ip}`, 30, 60 * 1000);
  if (!allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const admin = createAdminClient();

  // Look up order by Paystack reference
  const { data: order } = await admin
    .from("orders")
    .select("id, status")
    .eq("paystack_reference", reference)
    .maybeSingle();

  if (!order) {
    return NextResponse.json({ status: "not_found" }, { status: 404 });
  }

  const paidStatuses = ["paid", "confirmed", "delivered"];
  const failedStatuses = ["refunded", "disputed"];

  let status: string;
  if (paidStatuses.includes(order.status)) {
    status = "success";
  } else if (failedStatuses.includes(order.status)) {
    status = "failed";
  } else {
    status = "pending"; // still "pending"
  }

  return NextResponse.json({
    status,
    order_id: status === "success" ? order.id : undefined,
  });
}
