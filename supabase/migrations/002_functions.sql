-- ============================================================
-- AsoLink – Migration 002
-- RPC helper functions + Storage bucket policies
-- ============================================================

-- ── Atomic earnings increment ─────────────────────────────
-- Used by webhook handler to safely update host earnings
CREATE OR REPLACE FUNCTION increment_host_earnings(host_id UUID, amount BIGINT)
RETURNS VOID AS $$
BEGIN
  UPDATE hosts
  SET total_earnings = total_earnings + amount
  WHERE id = host_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── Auto-release: mark orders delivered after 14 days ─────
-- Run this as a scheduled cron job via pg_cron or Supabase scheduled functions
CREATE OR REPLACE FUNCTION auto_release_orders()
RETURNS INTEGER AS $$
DECLARE
  released INTEGER := 0;
BEGIN
  WITH updated AS (
    UPDATE orders
    SET status = 'delivered', received_at = NOW()
    WHERE status = 'paid'
      AND EXISTS (
        SELECT 1 FROM events
        WHERE events.id = orders.event_id
          AND events.deadline < NOW() - INTERVAL '14 days'
      )
    RETURNING id, event_id, amount_paid
  ),
  host_updates AS (
    SELECT e.host_id, SUM(u.amount_paid) AS total
    FROM updated u
    JOIN events e ON e.id = u.event_id
    GROUP BY e.host_id
  )
  SELECT COUNT(*) INTO released FROM updated;

  -- Update host earnings for auto-released orders
  UPDATE hosts h
  SET total_earnings = total_earnings + hu.total
  FROM (
    SELECT e.host_id, SUM(o.amount_paid) AS total
    FROM orders o
    JOIN events e ON e.id = o.event_id
    WHERE o.status = 'delivered'
      AND o.received_at >= NOW() - INTERVAL '1 minute' -- just released
    GROUP BY e.host_id
  ) hu
  WHERE h.id = hu.host_id;

  RETURN released;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── Storage bucket for fabric images ─────────────────────
-- Run these in the Supabase dashboard Storage tab, or via the API
-- The SQL below is for reference only (storage uses a different API)

-- Bucket: fabric-images (public reads, authenticated writes)
-- Policy: Users can only upload to their own folder (user_id/filename)
-- Policy: Anyone can read (public event pages need image access)

-- ── Indexes for common queries ────────────────────────────
CREATE INDEX IF NOT EXISTS idx_events_host_status ON events(host_id, status);
CREATE INDEX IF NOT EXISTS idx_events_slug_status ON events(slug, status);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_hosts_verification ON hosts(verification_status);
CREATE INDEX IF NOT EXISTS idx_otps_order_used ON otps(order_id, used, expires_at);
CREATE INDEX IF NOT EXISTS idx_transactions_type_status ON transactions(type, status);

-- ── Cleanup expired OTPs (run periodically) ───────────────
CREATE OR REPLACE FUNCTION cleanup_expired_otps()
RETURNS VOID AS $$
BEGIN
  DELETE FROM otps WHERE expires_at < NOW() - INTERVAL '1 day';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── Cleanup old payment attempts (run hourly) ─────────────
CREATE OR REPLACE FUNCTION cleanup_payment_attempts()
RETURNS VOID AS $$
BEGIN
  DELETE FROM payment_attempts WHERE attempted_at < NOW() - INTERVAL '2 hours';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
