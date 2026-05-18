-- ============================================================
-- Migration 003 — Add dispatched status, bank_name, avatar
-- Run in Supabase SQL Editor
-- ============================================================

-- Add 'dispatched' order status (host marked fabric as sent)
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'dispatched';

-- Store bank name directly so we never have to look it up again
ALTER TABLE hosts ADD COLUMN IF NOT EXISTS bank_name TEXT;

-- Store avatar URL for profile photos
ALTER TABLE hosts ADD COLUMN IF NOT EXISTS avatar_url TEXT;

-- Index for faster order lookups per guest phone (for order recovery)
CREATE INDEX IF NOT EXISTS idx_orders_guest_phone ON orders(guest_phone);
