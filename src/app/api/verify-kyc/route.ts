import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { createTransferRecipient } from "@/lib/paystack";
import { emailHostKYCApproved, emailHostKYCRejected } from "@/lib/email";
import { z } from "zod";

// POST /api/verify-kyc (admin only): approve or reject a pending host

const schema = z.object({
  host_id: z.string().uuid(),
  action: z.enum(["verify", "reject"]),
  rejection_reason: z.string().max(500).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerComponentClient();
    const { data: { user } } = await supabase.auth.getUser();
    // Fail closed if ADMIN_EMAIL was never set
    const adminEmail = process.env.ADMIN_EMAIL;
    if (!adminEmail || !user || user.email !== adminEmail) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let body: unknown;
    try { body = await request.json(); }
    catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

    const result = schema.safeParse(body);
    if (!result.success) return NextResponse.json({ error: "Validation failed" }, { status: 422 });

    const { host_id, action, rejection_reason } = result.data;
    const admin = createAdminClient();

    // Get host + their auth user email
    const { data: host } = await admin
      .from("hosts")
      .select("full_name, bank_code, bank_account_number, account_name, verification_status")
      .eq("id", host_id).single();

    if (!host) return NextResponse.json({ error: "Host not found" }, { status: 404 });

    // Only submissions waiting for review can be decided
    if (host.verification_status !== "pending") {
      return NextResponse.json({ error: "This host is not awaiting review" }, { status: 409 });
    }
    if (!host.bank_code || !host.bank_account_number || !host.account_name) {
      return NextResponse.json({ error: "Bank details are incomplete" }, { status: 409 });
    }

    const { data: authUser } = await admin.auth.admin.getUserById(host_id);
    const hostEmail = authUser?.user?.email;

    let recipientCode: string | null = null;
    if (action === "verify") {
      const recipientRes = await createTransferRecipient({
        name: host.account_name,
        account_number: host.bank_account_number,
        bank_code: host.bank_code,
      });
      recipientCode = recipientRes?.data?.recipient_code ?? null;
      if (!recipientCode) {
        return NextResponse.json({ error: "Paystack could not create the recipient" }, { status: 502 });
      }
    }

    const status = action === "verify" ? "verified" : "rejected";

    // Saves only if still pending with the same bank details we just checked
    const { data: updated, error: updateError } = await admin
      .from("hosts")
      .update({ verification_status: status, paystack_recipient_code: recipientCode })
      .eq("id", host_id)
      .eq("verification_status", "pending")
      .eq("bank_code", host.bank_code)
      .eq("bank_account_number", host.bank_account_number)
      .select("id");

    if (updateError || !updated?.length) {
      console.error("[verify-kyc] Update failed:", updateError?.message);
      return NextResponse.json({ error: "Could not update host. Refresh and retry." }, { status: 409 });
    }

    // Awaited: Vercel may kill unfinished requests
    if (hostEmail) {
      try {
        if (status === "verified") {
          await emailHostKYCApproved({ to: hostEmail, hostName: host.full_name });
        } else {
          await emailHostKYCRejected({ to: hostEmail, hostName: host.full_name, reason: rejection_reason });
        }
      } catch (err) {
        console.error("[verify-kyc] Email failed:", err instanceof Error ? err.message : "Unknown");
      }
    }

    return NextResponse.json({
      success: true,
      status,
      ...(recipientCode && { recipient_code: recipientCode }),
    });
  } catch (err) {
    console.error("[verify-kyc]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}