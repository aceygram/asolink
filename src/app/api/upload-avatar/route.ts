// POST /api/upload-avatar
// Auth required. Uploads profile photo to Supabase Storage and updates host record.
import { NextRequest, NextResponse } from "next/server";
import { createServerComponentClient, createAdminClient } from "@/lib/supabase-server";
import { createClient } from "@supabase/supabase-js";
import { rateLimit, getClientIP } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  const supabase = await createServerComponentClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ip = getClientIP(request);
  const { allowed } = rateLimit(`upload-avatar:${user.id}:${ip}`, 10, 60 * 60 * 1000);
  if (!allowed) return NextResponse.json({ error: "Too many uploads" }, { status: 429 });

  const formData = await request.formData();
  const file = formData.get("avatar") as File | null;

  if (!file) return NextResponse.json({ error: "No file provided" }, { status: 400 });

  // Validate file type and size server-side
  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (!allowedTypes.includes(file.type)) {
    return NextResponse.json({ error: "Only JPG, PNG, and WEBP images are allowed" }, { status: 422 });
  }
  if (file.size > 2 * 1024 * 1024) {
    return NextResponse.json({ error: "Image must be under 2MB" }, { status: 422 });
  }

  const ext = file.type.split("/")[1].replace("jpeg", "jpg");
  const fileName = `avatars/${user.id}/profile.${ext}`;

  // Use service role for storage upload
  const storageClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const arrayBuffer = await file.arrayBuffer();
  const { error: uploadError } = await storageClient.storage
    .from("fabric-images")
    .upload(fileName, arrayBuffer, {
      contentType: file.type,
      upsert: true, // overwrite existing avatar
    });

  if (uploadError) {
    console.error("[upload-avatar] Storage error:", uploadError.message);
    return NextResponse.json({ error: "Upload failed. Try again." }, { status: 500 });
  }

  const { data: urlData } = storageClient.storage
    .from("fabric-images")
    .getPublicUrl(fileName);

  // Cache-bust so the browser fetches the new image immediately
  const publicUrl = `${urlData.publicUrl}?t=${Date.now()}`;

  const admin = createAdminClient();
  await admin.from("hosts").update({ avatar_url: publicUrl }).eq("id", user.id);

  return NextResponse.json({ success: true, avatar_url: publicUrl });
}
