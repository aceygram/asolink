-- ============================================================
-- Migration 005 — Proper escrow model
-- Run in Supabase SQL Editor BEFORE deploying the code changes
-- ============================================================

-- Add pending_earnings (held in escrow, not yet withdrawable)
ALTER TABLE hosts ADD COLUMN IF NOT EXISTS pending_earnings BIGINT NOT NULL DEFAULT 0;

-- Add dispatched_at so we can track the 14-day release window
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ;

-- Update the increment function to support pending vs available
CREATE OR REPLACE FUNCTION increment_host_earnings(host_id UUID, amount BIGINT)
RETURNS VOID AS $$
BEGIN
  UPDATE hosts
  SET total_earnings = total_earnings + amount
  WHERE id = host_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- New function: add to escrow (pending)
CREATE OR REPLACE FUNCTION add_to_pending_earnings(host_id UUID, amount BIGINT)
RETURNS VOID AS $$
BEGIN
  UPDATE hosts
  SET pending_earnings = pending_earnings + amount
  WHERE id = host_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- New function: release from escrow to withdrawable balance
CREATE OR REPLACE FUNCTION release_pending_to_earnings(host_id UUID, amount BIGINT)
RETURNS VOID AS $$
BEGIN
  UPDATE hosts
  SET
    pending_earnings = GREATEST(0, pending_earnings - amount),
    total_earnings   = total_earnings + amount
  WHERE id = host_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Index for the auto-release cron (finds dispatched orders older than 14 days)
CREATE INDEX IF NOT EXISTS idx_orders_dispatched_at ON orders(dispatched_at)
  WHERE dispatched_at IS NOT NULL;

-- Index for the never-dispatched release query
CREATE INDEX IF NOT EXISTS idx_orders_pending_events ON orders(event_id, status, created_at);

-- ── Add guest_email to orders ─────────────────────────────
-- Optional — populated when guest provides email at checkout
ALTER TABLE orders ADD COLUMN IF NOT EXISTS guest_email TEXT;
CREATE INDEX IF NOT EXISTS idx_orders_guest_email ON orders(guest_email) WHERE guest_email IS NOT NULL;
