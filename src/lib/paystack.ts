// ============================================================
// AsoLink – Paystack Integration
//
// SECURITY: All Paystack API calls use the SECRET key and must
// only run on the server (Route Handlers / Edge Functions).
// The public key is only used to initialise the browser widget.
// ============================================================

import crypto from "crypto";

const PAYSTACK_BASE = "https://api.paystack.co";

function getSecretKey(): string {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error("PAYSTACK_SECRET_KEY is not set");
  return key;
}

// ── Shared fetch helper ───────────────────────────────────
async function paystackFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${PAYSTACK_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${getSecretKey()}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  const json = await res.json();

  if (!res.ok) {
    throw new Error(
      `Paystack error ${res.status}: ${json.message || "Unknown error"}`
    );
  }

  return json as T;
}

// ── Types ─────────────────────────────────────────────────
export interface InitializePaymentParams {
  email: string; // Required by Paystack (use a guest placeholder if no email)
  amount: number; // In KOBO
  reference: string;
  metadata: {
    event_id: string;
    order_id: string;
    guest_name: string;
    guest_phone: string;
    guest_email?: string;
    size: string;
    cancel_action?: string;
  };
  callback_url: string;
}

export interface PaystackTransaction {
  reference: string;
  status: string;
  amount: number;
  metadata: Record<string, unknown>;
  customer: { email: string; phone: string };
}

export interface CreateRecipientParams {
  name: string;
  account_number: string;
  bank_code: string;
  currency?: string;
}

export interface TransferParams {
  source: "balance";
  reason: string;
  amount: number; // kobo
  recipient: string; // recipient_code
  reference: string;
}

// ── Webhook Signature Verification ───────────────────────
/**
 * Verifies that a webhook payload came from Paystack.
 * MUST be called before trusting any webhook data.
 */
export function verifyPaystackSignature(
  payload: string,
  signature: string
): boolean {
  const secret = process.env.PAYSTACK_WEBHOOK_SECRET;
  if (!secret) throw new Error("PAYSTACK_WEBHOOK_SECRET is not set");

  const expectedSignature = crypto
    .createHmac("sha512", secret)
    .update(payload)
    .digest("hex");

  // Use timingSafeEqual to prevent timing attacks
  const sigBuffer = Buffer.from(signature, "hex");
  const expectedBuffer = Buffer.from(expectedSignature, "hex");

  if (sigBuffer.length !== expectedBuffer.length) return false;

  return crypto.timingSafeEqual(sigBuffer, expectedBuffer);
}

// ── Initialize Payment ────────────────────────────────────
export async function initializePayment(params: InitializePaymentParams) {
  return paystackFetch<{
    status: boolean;
    data: { authorization_url: string; access_code: string; reference: string };
  }>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

// ── Verify Transaction ────────────────────────────────────
export async function verifyTransaction(reference: string) {
  return paystackFetch<{
    status: boolean;
    data: PaystackTransaction & { paid_at: string; channel: string };
  }>(`/transaction/verify/${encodeURIComponent(reference)}`);
}

// ── Create Transfer Recipient ─────────────────────────────
export async function createTransferRecipient(params: CreateRecipientParams) {
  return paystackFetch<{
    status: boolean;
    data: { recipient_code: string; active: boolean };
  }>("/transferrecipient", {
    method: "POST",
    body: JSON.stringify({
      type: "nuban",
      currency: "NGN",
      ...params,
    }),
  });
}

// ── Initiate Transfer (Payout) ────────────────────────────
export async function initiateTransfer(params: TransferParams) {
  return paystackFetch<{
    status: boolean;
    data: { transfer_code: string; status: string };
  }>("/transfer", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

// ── Resolve Bank Account (for verification UI) ────────────
export async function resolveBankAccount(
  account_number: string,
  bank_code: string
) {
  return paystackFetch<{
    status: boolean;
    data: { account_name: string; account_number: string };
  }>(
    `/bank/resolve?account_number=${encodeURIComponent(account_number)}&bank_code=${encodeURIComponent(bank_code)}`
  );
}

// ── List Banks ────────────────────────────────────────────
export async function listBanks() {
  return paystackFetch<{
    status: boolean;
    data: Array<{ name: string; code: string; slug: string }>;
  }>("/bank?country=nigeria&perPage=100");
}

// ── Helper: Generate unique payment reference ─────────────
export function generatePaymentReference(): string {
  const timestamp = Date.now().toString(36);
  const random = crypto.randomBytes(4).toString("hex");
  return `ASL-${timestamp}-${random}`.toUpperCase();
}

// ── Platform fee calculation ──────────────────────────────
export function calculatePlatformFee(
  amountKobo: number,
  tier: "free" | "premium" | "pro" = "free"
): number {
  const rates = { free: 0.03, premium: 0.025, pro: 0.02 };
  return Math.round(amountKobo * rates[tier]);
}
