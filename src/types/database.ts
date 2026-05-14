// ============================================================
// AsoLink – Database Type Definitions
// Mirrors the Supabase PostgreSQL schema exactly.
// ============================================================

export type EventStatus = "draft" | "active" | "closed" | "completed";
export type DeliveryType = "pickup" | "delivery";
export type OrderStatus =
  | "pending"
  | "paid"
  | "confirmed"
  | "delivered"
  | "disputed"
  | "refunded";
export type VerificationStatus = "pending" | "verified" | "rejected";
export type TransactionType = "payment_in" | "payout_out" | "fee" | "refund";
export type TransactionStatus = "pending" | "success" | "failed";

// ── Events ────────────────────────────────────────────────
export interface Event {
  id: string;
  host_id: string;
  title: string;
  slug: string;
  fabric_image_url: string;
  price_per_unit: number; // stored in kobo
  delivery_fee: number | null; // stored in kobo
  deadline: string; // ISO timestamp
  pickup_address: string;
  status: EventStatus;
  total_slots: number | null;
  size_options: string[]; // e.g. ["Free size","S","M","L","XL","Custom"]
  description: string | null;
  created_at: string;
  updated_at: string;
  // Joined fields (not stored in DB)
  hosts?: Pick<Host, "full_name">;
}

// ── Orders ────────────────────────────────────────────────
export interface Order {
  id: string;
  event_id: string;
  guest_name: string;
  guest_phone: string;
  guest_whatsapp: string;
  size: string;
  delivery_type: DeliveryType;
  delivery_address: string | null;
  amount_paid: number; // stored in kobo
  paystack_reference: string;
  status: OrderStatus;
  received_at: string | null;
  created_at: string;
  // Joined
  events?: Pick<Event, "title" | "slug" | "pickup_address" | "deadline">;
}

// ── Hosts ─────────────────────────────────────────────────
export interface Host {
  id: string; // same as auth.users.id
  full_name: string;
  bvn: string; // encrypted cipher text – NEVER log
  bank_code: string;
  bank_account_number: string;
  account_name: string;
  paystack_recipient_code: string;
  verification_status: VerificationStatus;
  total_earnings: number; // kobo
  subscription_tier: "free" | "premium" | "pro";
  created_at: string;
}

// ── Transactions ──────────────────────────────────────────
export interface Transaction {
  id: string;
  order_id: string | null; // null for payout_out records
  type: TransactionType;
  amount: number; // kobo
  paystack_reference: string;
  status: TransactionStatus;
  created_at: string;
}

// ── Dashboard summaries (derived, not stored) ─────────────
export interface HostDashboardStats {
  total_events: number;
  active_events: number;
  total_orders: number;
  paid_orders: number;
  total_collected_kobo: number;
  available_payout_kobo: number;
}

export interface EventOrderSummary {
  event: Event;
  total_orders: number;
  paid_orders: number;
  size_breakdown: Record<string, number>;
  delivery_count: number;
  pickup_count: number;
  total_collected_kobo: number;
}
