# AsoLink 🎊

> **Stop chasing people for Aso-Ebi money.**

AsoLink is a full-stack self-service platform for Nigerians to coordinate Aso-Ebi (traditional wedding/event fabric) group orders — replacing WhatsApp spreadsheets and manual bank transfers.

---

## ✅ Build Status

All 23 routes compile successfully with zero TypeScript errors and zero ESLint errors.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14 App Router, TypeScript, Tailwind CSS |
| Backend/DB | Supabase (PostgreSQL + Auth + Storage + RLS) |
| Payments | Paystack (card, bank transfer, USSD, payouts) |
| Notifications | Termii (SMS) |
| Security | AES-256-GCM BVN encryption, HMAC-SHA512 webhook verification, Zod validation |
| Hosting | Vercel (frontend) + Supabase (backend) |

---

## Quick Start (Local Development)

### 1. Install dependencies

```bash
npm install
```

### 2. Set up environment variables

```bash
cp .env.example .env.local
# Fill in all values — see Environment Variables section below
```

### 3. Set up the database

Run the two SQL migration files in your Supabase SQL Editor (in order):
```
supabase/migrations/001_initial_schema.sql
supabase/migrations/002_functions.sql
```

### 4. Create Supabase Storage bucket

In Supabase Dashboard → Storage → New bucket:
- **Name:** `fabric-images`
- **Public:** ✅ Yes

Add upload policy (SQL Editor):
```sql
CREATE POLICY "Users upload to own folder" ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id = 'fabric-images'
  AND auth.uid()::text = (storage.foldername(name))[1]
);
```

### 5. Run locally

```bash
npm run dev
```

Visit [http://localhost:3000](http://localhost:3000)

---

## Environment Variables

Copy `.env.example` to `.env.local`:

```env
# ── Supabase ─────────────────────────────────────────────
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...          # Safe to expose (used in browser)
SUPABASE_SERVICE_ROLE_KEY=eyJ...              # ⚠️ SERVER ONLY — never expose

# ── Paystack ─────────────────────────────────────────────
NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY=pk_test_xxx   # Safe to expose (payment widget)
PAYSTACK_SECRET_KEY=sk_test_xxx               # ⚠️ SERVER ONLY — never expose
PAYSTACK_WEBHOOK_SECRET=whsec_xxx             # ⚠️ SERVER ONLY

# ── Termii SMS ────────────────────────────────────────────
TERMII_API_KEY=TLxxx                          # ⚠️ SERVER ONLY
TERMII_SENDER_ID=AsoLink

# ── BVN Encryption (AES-256-GCM) ─────────────────────────
# Generate: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
ENCRYPTION_KEY=your_64_char_hex_string        # ⚠️ SERVER ONLY — back this up safely!

# ── App ───────────────────────────────────────────────────
NEXT_PUBLIC_APP_URL=http://localhost:3000     # Change to https://asolink.ng in prod
ADMIN_EMAIL=admin@yourdomain.com             # Only this email gets admin access
```

---

## Paystack Setup

1. Sign up at [paystack.com](https://paystack.com)
2. **Settings → API Keys & Webhooks** → copy Test Secret + Public keys
3. **Webhooks** → Add URL: `https://your-domain.com/api/paystack-webhook`
   - Subscribe to: `charge.success`, `transfer.success`, `transfer.failed`, `transfer.reversed`
   - Copy Webhook Secret → `PAYSTACK_WEBHOOK_SECRET`

### Testing Paystack Webhooks Locally

```bash
# Use ngrok to expose localhost
npx ngrok http 3000
# Add https://xxxx.ngrok.io/api/paystack-webhook to Paystack dashboard
```

Test card: `4084 0840 8408 4081`, expiry: any future date, CVV: `408`

---

## Termii Setup

1. Sign up at [termii.com](https://termii.com)
2. Get API key → `TERMII_API_KEY`
3. Register sender ID `AsoLink` → `TERMII_SENDER_ID` (takes 1–3 business days for approval)

---

## Deployment to Vercel

```bash
# 1. Push to GitHub
git init && git add . && git commit -m "Initial commit"
git remote add origin https://github.com/your-username/asolink.git
git push -u origin main

# 2. Import at vercel.com → New Project → Import from GitHub
# 3. Add all .env.example variables in Vercel → Settings → Environment Variables
# 4. Set NEXT_PUBLIC_APP_URL=https://asolink.ng
# 5. Add custom domain asolink.ng in Vercel → Settings → Domains
```

---

## Security Architecture

| Concern | Solution |
|---------|---------|
| BVN storage | AES-256-GCM encrypted ciphertext; key never logged |
| BVN duplicate check | HMAC hash comparison; no plaintext exposed |
| Paystack webhooks | HMAC-SHA512 `timingSafeEqual` verification before any processing |
| OTP verification | SHA-256 hashed; `timingSafeEqual` comparison; 10-minute expiry |
| Rate limiting | Per-IP limits on payments (5/hr), OTPs (3/10min), payouts (3/hr) |
| Auth protection | Next.js middleware guards `/dashboard`, `/create-event`, `/onboarding`, `/admin` |
| Row Level Security | RLS enabled on all 6 database tables |
| Input validation | Zod schemas on both client and server for every endpoint |
| Secret exposure | Zero `NEXT_PUBLIC_` prefix on sensitive keys; server-only imports guarded |

---

## Project Structure

```
src/
├── app/
│   ├── page.tsx                    # Landing page (/)
│   ├── (auth)/
│   │   ├── login/page.tsx
│   │   ├── signup/page.tsx
│   │   └── onboarding/page.tsx     # 3-step KYC
│   ├── dashboard/
│   │   ├── page.tsx                # Host dashboard
│   │   └── events/[id]/page.tsx    # Event detail + orders
│   ├── create-event/page.tsx
│   ├── e/[slug]/                   # Public event + checkout
│   ├── payment/verify/[reference]/
│   ├── order/[id]/                 # Guest order tracking
│   ├── admin/                      # KYC queue + disputes
│   └── api/                        # 12 Route Handlers
│       ├── create-event/
│       ├── initiate-payment/       # Creates order + Paystack URL
│       ├── paystack-webhook/       # Signature-verified event handler
│       ├── verify-payment/         # Polling endpoint
│       ├── request-payout/         # Host bank transfer
│       ├── onboarding/             # Save encrypted KYC
│       ├── resolve-account/        # Paystack bank account lookup
│       ├── banks/                  # Nigerian banks list
│       ├── send-otp/
│       ├── confirm-receipt/
│       ├── verify-kyc/             # Admin: approve/reject host
│       └── resolve-dispute/        # Admin: refund or release
├── lib/
│   ├── supabase.ts                 # Browser client (use client only)
│   ├── supabase-server.ts          # Server client + admin client
│   ├── paystack.ts                 # All Paystack API functions
│   ├── termii.ts                   # SMS notification templates
│   ├── encryption.ts               # AES-256-GCM for BVN
│   └── rate-limit.ts               # In-memory rate limiter
├── utils/
│   ├── formatters.ts               # NGN currency, dates, slugs
│   └── validators.ts               # Zod schemas (shared client+server)
└── types/
    └── database.ts                 # TypeScript DB types

supabase/
└── migrations/
    ├── 001_initial_schema.sql      # Tables, RLS, enums, indexes
    └── 002_functions.sql           # RPC helpers, cleanup jobs
```

---

## API Reference

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `POST` | `/api/create-event` | Host session | Create event, returns share URL |
| `POST` | `/api/initiate-payment` | None | Create order + Paystack checkout URL |
| `POST` | `/api/paystack-webhook` | HMAC signature | Handle payment/transfer events |
| `GET` | `/api/verify-payment?reference=` | None | Poll payment status |
| `POST` | `/api/request-payout` | Host session | Initiate bank transfer |
| `POST` | `/api/onboarding` | Host session | Save profile + encrypted KYC |
| `GET` | `/api/resolve-account?account_number=&bank_code=` | None | Verify bank account |
| `GET` | `/api/banks` | None | List Nigerian banks |
| `POST` | `/api/send-otp` | None | Send receipt confirmation OTP |
| `POST` | `/api/confirm-receipt` | OTP | Mark order as delivered |
| `POST` | `/api/verify-kyc` | Admin only | Approve/reject host KYC |
| `POST` | `/api/resolve-dispute` | Admin only | Refund or release disputed funds |

---

## Phase 2 Roadmap

- [ ] Paystack Subscriptions for Premium/Pro tiers
- [ ] Automated WhatsApp reminders via Termii
- [ ] Delivery logistics (Sendbox / Kobo360)
- [ ] Fabric vendor marketplace
- [ ] Analytics dashboard with charts
- [ ] Guest group chat per event

---

## License

MIT © 2025 AsoLink
