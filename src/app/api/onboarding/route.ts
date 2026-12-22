import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { hostProfileSchema } from "@/utils/validators";

// POST /api/onboarding
// Saves name + phone only. BVN and bank details are handled by /api/kyc.
export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerComponentClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body: unknown;
    try { body = await request.json(); }
    catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

    // Zod drops any extra fields, so nobody can sneak in verification_status
    const result = hostProfileSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.flatten() },
        { status: 422 }
      );
    }

    const { full_name, phone } = result.data;
    const admin = createAdminClient();

    // Create the row for new users (errors if it exists, which is fine)
    await admin.from("hosts").insert({ id: user.id, full_name, phone });

    // Update name + phone only; verification_status is never touched
    const { error } = await admin
      .from("hosts")
      .update({ full_name, phone })
      .eq("id", user.id);

    if (error) {
      console.error("[onboarding] Profile save failed:", error.message);
      return NextResponse.json({ error: "Failed to save profile" }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[onboarding]", err instanceof Error ? err.message : "Unknown error");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}