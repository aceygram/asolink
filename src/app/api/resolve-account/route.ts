// ============================================================
// GET /api/resolve-account?account_number=&bank_code=
// Used in onboarding to verify account name before submission.
// Server-side proxy so Paystack secret key is never exposed.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { rateLimit, getClientIP } from "@/lib/rate-limit";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const account_number = searchParams.get("account_number")?.trim();
  const bank_code = searchParams.get("bank_code")?.trim();

  if (!account_number || !bank_code) {
    return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
  }

  // Validate inputs server-side
  if (!/^\d{10}$/.test(account_number) || !/^\d{3,6}$/.test(bank_code)) {
    return NextResponse.json({ error: "Invalid parameters" }, { status: 422 });
  }

  // Rate limit: 20 lookups per IP per 10 minutes
  const ip = getClientIP(request);
  const { allowed } = rateLimit(`resolve-account:${ip}`, 20, 10 * 60 * 1000);
  if (!allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const res = await fetch(
      `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(account_number)}&bank_code=${encodeURIComponent(bank_code)}`,
      {
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        },
        next: { revalidate: 0 }, // Don't cache - account details can change
      }
    );

    const data = await res.json();

    if (!res.ok || !data.status) {
      return NextResponse.json({ error: "Could not resolve account" }, { status: 400 });
    }

    // Only return safe fields - never return internal Paystack IDs
    return NextResponse.json({
      account_name: data.data.account_name,
      account_number: data.data.account_number,
    });
  } catch {
    return NextResponse.json({ error: "Failed to verify account" }, { status: 500 });
  }
}
