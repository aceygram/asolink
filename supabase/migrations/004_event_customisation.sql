-- ============================================================
-- Migration 004 — Event customisation + analytics indexes
-- Run in Supabase SQL Editor
-- ============================================================

-- Event branding fields
ALTER TABLE events ADD COLUMN IF NOT EXISTS accent_color TEXT DEFAULT '#0D6E4B';
ALTER TABLE events ADD COLUMN IF NOT EXISTS tagline TEXT CHECK (char_length(tagline) <= 120);
ALTER TABLE events ADD COLUMN IF NOT EXISTS cover_image_url TEXT; -- optional wider banner

-- Index for analytics queries
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_orders_host_via_events ON orders(event_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_events_deadline_status ON events(deadline, status);
