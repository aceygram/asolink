// ============================================================
// GET /api/banks
// Public. Returns list of Nigerian banks from Paystack.
// Cached for 24h to avoid hammering Paystack API.
// ============================================================

import { NextResponse } from "next/server";
import { listBanks } from "@/lib/paystack";

// Force dynamic so this route isn't statically evaluated during build
// (Paystack key is only available at runtime)
export const dynamic = "force-dynamic";
export const revalidate = 86400; // Cache responses for 24h at CDN level

export async function GET() {
  try {
    const res = await listBanks();
    return NextResponse.json({ banks: res.data }, { status: 200 });
  } catch (err) {
    console.error("[banks] Error fetching banks:", err);
    return NextResponse.json({ error: "Failed to fetch banks" }, { status: 500 });
  }
}
