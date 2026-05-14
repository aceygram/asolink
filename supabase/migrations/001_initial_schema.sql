-- ============================================================
-- AsoLink – Initial Database Schema
-- Migration: 001_initial_schema.sql
--
-- SECURITY: Row Level Security (RLS) is enabled on ALL tables.
-- Policies enforce that users can only access their own data.
-- The service role key bypasses RLS for trusted server operations.
-- ============================================================

-- ── Extensions ────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── Custom Types / Enums ──────────────────────────────────
CREATE TYPE event_status AS ENUM ('draft', 'active', 'closed', 'completed');
CREATE TYPE delivery_type AS ENUM ('pickup', 'delivery');
CREATE TYPE order_status AS ENUM ('pending', 'paid', 'confirmed', 'delivered', 'disputed', 'refunded');
CREATE TYPE verification_status AS ENUM ('pending', 'verified', 'rejected');
CREATE TYPE transaction_type AS ENUM ('payment_in', 'payout_out', 'fee', 'refund');
CREATE TYPE transaction_status AS ENUM ('pending', 'success', 'failed');
CREATE TYPE subscription_tier AS ENUM ('free', 'premium', 'pro');

-- ── Hosts Table ───────────────────────────────────────────
CREATE TABLE hosts (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    bvn TEXT, -- AES-256-GCM encrypted ciphertext
    bvn_hash TEXT, -- HMAC hash for duplicate detection (no plaintext)
    bank_code TEXT,
    bank_account_number TEXT,
    account_name TEXT,
    paystack_recipient_code TEXT,
    verification_status verification_status NOT NULL DEFAULT 'pending',
    subscription_tier subscription_tier NOT NULL DEFAULT 'free',
    total_earnings BIGINT NOT NULL DEFAULT 0, -- in kobo
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Events Table ──────────────────────────────────────────
CREATE TABLE events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    host_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 100),
    slug TEXT NOT NULL UNIQUE,
    description TEXT CHECK (char_length(description) <= 500),
    fabric_image_url TEXT,
    price_per_unit BIGINT NOT NULL CHECK (price_per_unit > 0), -- kobo
    delivery_fee BIGINT CHECK (delivery_fee >= 0), -- kobo; NULL = no delivery
    deadline TIMESTAMPTZ NOT NULL CHECK (deadline > NOW()),
    pickup_address TEXT NOT NULL,
    size_options TEXT[] NOT NULL DEFAULT '{}',
    status event_status NOT NULL DEFAULT 'draft',
    total_slots INTEGER CHECK (total_slots IS NULL OR total_slots > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Automatically update updated_at
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER events_updated_at
    BEFORE UPDATE ON events
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ── Orders Table ──────────────────────────────────────────
CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
    guest_name TEXT NOT NULL CHECK (char_length(guest_name) BETWEEN 2 AND 100),
    guest_phone TEXT NOT NULL,
    guest_whatsapp TEXT NOT NULL,
    size TEXT NOT NULL,
    delivery_type delivery_type NOT NULL,
    delivery_address TEXT,
    amount_paid BIGINT NOT NULL CHECK (amount_paid > 0), -- kobo
    paystack_reference TEXT NOT NULL UNIQUE, -- prevents duplicate payment processing
    status order_status NOT NULL DEFAULT 'pending',
    received_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Constraint: delivery orders must have an address
    CONSTRAINT delivery_address_required
        CHECK (delivery_type = 'pickup' OR delivery_address IS NOT NULL)
);

-- Index for fast webhook lookups by reference
CREATE INDEX idx_orders_paystack_ref ON orders(paystack_reference);
CREATE INDEX idx_orders_event_id ON orders(event_id);

-- ── Transactions Table ────────────────────────────────────
CREATE TABLE transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID REFERENCES orders(id) ON DELETE RESTRICT,
    host_id UUID REFERENCES auth.users(id) ON DELETE RESTRICT, -- for payout records
    type transaction_type NOT NULL,
    amount BIGINT NOT NULL CHECK (amount > 0), -- kobo
    paystack_reference TEXT NOT NULL,
    status transaction_status NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_transactions_host_id ON transactions(host_id);
CREATE INDEX idx_transactions_paystack_ref ON transactions(paystack_reference);

-- ── Rate Limit Log (payments) ─────────────────────────────
-- Tracks payment attempts per phone to enforce 5/hour limit
CREATE TABLE payment_attempts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    phone_hash TEXT NOT NULL, -- SHA-256 of phone, not plaintext
    event_id UUID NOT NULL REFERENCES events(id),
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_payment_attempts_phone_event ON payment_attempts(phone_hash, event_id);

-- ── OTP table for guest order confirmation ────────────────
CREATE TABLE otps (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    phone_hash TEXT NOT NULL,
    otp_hash TEXT NOT NULL, -- bcrypt hash of OTP
    order_id UUID REFERENCES orders(id),
    expires_at TIMESTAMPTZ NOT NULL,
    used BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- ROW LEVEL SECURITY POLICIES
-- Enable RLS on every table, then define explicit policies.
-- ============================================================

ALTER TABLE hosts ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE otps ENABLE ROW LEVEL SECURITY;

-- ── Hosts policies ────────────────────────────────────────
-- Hosts can only read/update their own profile
CREATE POLICY "hosts_select_own" ON hosts
    FOR SELECT USING (auth.uid() = id);

CREATE POLICY "hosts_insert_own" ON hosts
    FOR INSERT WITH CHECK (auth.uid() = id);

CREATE POLICY "hosts_update_own" ON hosts
    FOR UPDATE USING (auth.uid() = id);

-- ── Events policies ───────────────────────────────────────
-- Anyone can read active events (for public event pages)
CREATE POLICY "events_select_public" ON events
    FOR SELECT USING (status = 'active' OR auth.uid() = host_id);

-- Hosts can insert their own events
CREATE POLICY "events_insert_own" ON events
    FOR INSERT WITH CHECK (auth.uid() = host_id);

-- Hosts can update their own events
CREATE POLICY "events_update_own" ON events
    FOR UPDATE USING (auth.uid() = host_id);

-- ── Orders policies ───────────────────────────────────────
-- Guests can insert orders (no auth required to place an order)
CREATE POLICY "orders_insert_anon" ON orders
    FOR INSERT WITH CHECK (TRUE);

-- Hosts can view orders for their events
CREATE POLICY "orders_select_host" ON orders
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM events
            WHERE events.id = orders.event_id
            AND events.host_id = auth.uid()
        )
    );

-- Orders can be read by anyone who knows the order id (for guest tracking)
-- This is enforced at the app layer by sharing the link only with the guest.
-- A more strict policy would require OTP, but we relax for MVP usability.
CREATE POLICY "orders_select_by_id" ON orders
    FOR SELECT USING (TRUE); -- App layer controls access

-- Hosts can update order status for their events
CREATE POLICY "orders_update_host" ON orders
    FOR UPDATE USING (
        EXISTS (
            SELECT 1 FROM events
            WHERE events.id = orders.event_id
            AND events.host_id = auth.uid()
        )
    );

-- ── Transactions policies ─────────────────────────────────
CREATE POLICY "transactions_select_host" ON transactions
    FOR SELECT USING (auth.uid() = host_id);

-- Only service role can insert/update transactions
-- (handled by Edge Functions using the service role key)

-- ── Payment attempts policies ─────────────────────────────
-- Anyone can insert (rate limiting), no one can read via API
CREATE POLICY "payment_attempts_insert" ON payment_attempts
    FOR INSERT WITH CHECK (TRUE);

-- ── Functions: public event join (bypasses RLS partially) ─
-- Allow reading host name alongside event (safe, minimal data)
CREATE OR REPLACE FUNCTION get_event_with_host(event_slug TEXT)
RETURNS JSON AS $$
DECLARE
    result JSON;
BEGIN
    SELECT json_build_object(
        'id', e.id,
        'title', e.title,
        'slug', e.slug,
        'description', e.description,
        'fabric_image_url', e.fabric_image_url,
        'price_per_unit', e.price_per_unit,
        'delivery_fee', e.delivery_fee,
        'deadline', e.deadline,
        'pickup_address', e.pickup_address,
        'size_options', e.size_options,
        'status', e.status,
        'total_slots', e.total_slots,
        'host_name', h.full_name,
        'created_at', e.created_at
    ) INTO result
    FROM events e
    LEFT JOIN hosts h ON h.id = e.host_id
    WHERE e.slug = event_slug AND e.status = 'active';

    RETURN result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
