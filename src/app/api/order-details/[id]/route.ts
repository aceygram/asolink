import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { z } from "zod";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const admin = createAdminClient();
  const { data: order } = await admin
    .from("orders")
    .select("id, guest_name, size, delivery_type, delivery_address, amount_paid, status, received_at, created_at, event_id")
    .eq("id", id)
    .single();
  if (!order) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { data: event } = await admin
    .from("events").select("title, pickup_address").eq("id", order.event_id).single();

  return NextResponse.json({
    order: { ...order, event_title: event?.title ?? "—", pickup_address: event?.pickup_address ?? "—" },
  });
}