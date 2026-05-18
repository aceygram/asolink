import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { createTransferRecipient } from "@/lib/paystack";
import { emailHostKYCApproved, emailHostKYCRejected } from "@/lib/email";
import { z } from "zod";

const schema = z.object({
  host_id: z.string().uuid(),
  action: z.enum(["verify", "reject"]),
  rejection_reason: z.string().max(500).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerComponentClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || user.email !== process.env.ADMIN_EMAIL) {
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
      .select("full_name, bank_code, bank_account_number, account_name")
      .eq("id", host_id).single();

    if (!host) return NextResponse.json({ error: "Host not found" }, { status: 404 });

    const { data: authUser } = await admin.auth.admin.getUserById(host_id);
    const hostEmail = authUser?.user?.email;

    if (action === "reject") {
      await admin.from("hosts").update({ verification_status: "rejected" }).eq("id", host_id);

      // Email host about rejection
      if (hostEmail) {
        emailHostKYCRejected({
          to: hostEmail, hostName: host.full_name, reason: rejection_reason,
        }).catch(console.error);
      }
      return NextResponse.json({ success: true, status: "rejected" });
    }

    // Create Paystack recipient
    const recipientRes = await createTransferRecipient({
      name: host.account_name || host.full_name,
      account_number: host.bank_account_number,
      bank_code: host.bank_code,
    });

    await admin.from("hosts").update({
      verification_status: "verified",
      paystack_recipient_code: recipientRes.data.recipient_code,
    }).eq("id", host_id);

    // Email host about approval
    if (hostEmail) {
      emailHostKYCApproved({ to: hostEmail, hostName: host.full_name }).catch(console.error);
    }

    return NextResponse.json({ success: true, status: "verified", recipient_code: recipientRes.data.recipient_code });
  } catch (err) {
    console.error("[verify-kyc]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
