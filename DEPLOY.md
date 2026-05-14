# 🚀 Deploy AsoLink to Vercel — Step by Step

Follow these steps exactly. Should take about 20 minutes total.

---

## STEP 1 — Create GitHub Repository (3 min)

1. Go to https://github.com/new
2. Repository name: `asolink`
3. Visibility: **Private** (important — code has your config)
4. Do NOT initialise with README
5. Click **Create repository**

Then run these commands in your terminal (in the `asolink` folder):

```bash
git remote add origin https://github.com/YOUR_USERNAME/asolink.git
git push -u origin main
```

---

## STEP 2 — Create Supabase Project (5 min)

1. Go to https://supabase.com → **New project**
2. Name: `asolink`
3. Set a strong **database password** (save it somewhere safe)
4. Region: **West EU** or closest to Nigeria
5. Click **Create new project** and wait ~2 min

### Run the database migrations

In your Supabase project → **SQL Editor** → click **New query**:

**Query 1:** Paste the entire contents of `supabase/migrations/001_initial_schema.sql` → Run

**Query 2:** Paste the entire contents of `supabase/migrations/002_functions.sql` → Run

### Create Storage bucket

In Supabase → **Storage** → **New bucket**:
- Name: `fabric-images`
- ✅ Public bucket

Then in **SQL Editor** run:
```sql
CREATE POLICY "Users upload to own folder" ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id = 'fabric-images'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "Anyone can view fabric images" ON storage.objects
FOR SELECT USING (bucket_id = 'fabric-images');
```

### Get your Supabase keys

Go to **Settings → API**:
- Copy **Project URL** → this is your `NEXT_PUBLIC_SUPABASE_URL`
- Copy **anon public** key → this is your `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- Copy **service_role secret** key → this is your `SUPABASE_SERVICE_ROLE_KEY`

---

## STEP 3 — Create Paystack Account (5 min)

1. Go to https://paystack.com → Sign up
2. After signup, go to **Settings → API Keys & Webhooks**
3. You'll see **Test** keys — use these for now:
   - Copy **Test Public Key** → `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY`
   - Copy **Test Secret Key** → `PAYSTACK_SECRET_KEY`
4. Under **Webhooks**, click **Add new webhook** (you'll fill in the URL after deployment)
   - For now, note: the URL will be `https://YOUR-VERCEL-URL/api/paystack-webhook`
   - Copy the webhook secret shown → `PAYSTACK_WEBHOOK_SECRET`

---

## STEP 4 — Create Termii Account (2 min)

1. Go to https://termii.com → Sign up
2. After signup, go to **Settings → API Token**
3. Copy your API key → `TERMII_API_KEY`
4. Sender ID: for now use `N-Alert` (a pre-approved ID that works immediately)
   - Set `TERMII_SENDER_ID=N-Alert`
   - (Register `AsoLink` as a custom sender ID later — takes 1-3 days)

---

## STEP 5 — Generate Encryption Key (30 sec)

Run this in your terminal to generate a secure key for BVN encryption:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copy the output → this is your `ENCRYPTION_KEY`

**⚠️ Save this key somewhere extremely safe (password manager). If you lose it, you cannot decrypt stored BVNs.**

---

## STEP 6 — Deploy to Vercel (5 min)

1. Go to https://vercel.com → **Add New Project**
2. Click **Import Git Repository** → connect your GitHub if not already connected
3. Select the `asolink` repo
4. Framework: **Next.js** (auto-detected)
5. Before clicking Deploy, click **Environment Variables** and add ALL of these:

```
NEXT_PUBLIC_SUPABASE_URL          = https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY     = eyJhbGci...
SUPABASE_SERVICE_ROLE_KEY         = eyJhbGci...
NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY   = pk_test_xxx
PAYSTACK_SECRET_KEY               = sk_test_xxx
PAYSTACK_WEBHOOK_SECRET           = whsec_xxx
TERMII_API_KEY                    = TLxxx
TERMII_SENDER_ID                  = N-Alert
ENCRYPTION_KEY                    = (your 64-char hex from Step 5)
NEXT_PUBLIC_APP_URL               = https://YOUR-PROJECT.vercel.app
ADMIN_EMAIL                       = your@email.com
```

> For `NEXT_PUBLIC_APP_URL`: You can set this to a placeholder first and update it once Vercel gives you the URL. The URL format is usually `https://asolink-xxxx.vercel.app`

6. Click **Deploy**

---

## STEP 7 — Post-Deployment Setup (2 min)

Once deployed:

### Update NEXT_PUBLIC_APP_URL
1. In Vercel → Your project → **Settings → Environment Variables**
2. Edit `NEXT_PUBLIC_APP_URL` → set to your actual Vercel URL (e.g. `https://asolink-abc123.vercel.app`)
3. Redeploy: **Deployments** → click the three dots on your deployment → **Redeploy**

### Add Paystack Webhook URL
1. In Paystack dashboard → **Settings → API Keys & Webhooks → Webhooks**
2. Set webhook URL to: `https://YOUR-VERCEL-URL/api/paystack-webhook`
3. Subscribe to: `charge.success`, `transfer.success`, `transfer.failed`, `transfer.reversed`

### Create your admin account
1. Visit `https://YOUR-VERCEL-URL/signup`
2. Sign up with the same email you set as `ADMIN_EMAIL`
3. Visit `https://YOUR-VERCEL-URL/admin` — you should see the admin panel

---

## Testing the Full Flow

1. **Create a host account**: `/signup` → `/onboarding` (use a fake BVN: `12345678901` for testing)
2. **Create an event**: `/create-event`  
3. **Copy the share link** and open it in an incognito window
4. **Place a test order** using Paystack test card: `4084 0840 8408 4081`, any future date, CVV `408`
5. **Check the dashboard** — order should appear as paid

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| "Missing env var" error | Check Vercel → Settings → Environment Variables → redeploy |
| Auth not working | Check Supabase → Authentication → URL Configuration → add your Vercel URL to allowed redirect URLs |
| Images not loading | Check Supabase Storage bucket is set to Public |
| Webhook not triggering | Check Paystack webhook URL is exactly right and uses HTTPS |

### Supabase Auth Redirect URLs

In Supabase → **Authentication → URL Configuration**, add:
```
https://YOUR-VERCEL-URL/
https://YOUR-VERCEL-URL/onboarding
https://YOUR-VERCEL-URL/reset-password
```

---

## You're live! 🎊

Share `https://YOUR-VERCEL-URL/` and start collecting Aso-Ebi payments.

When you're ready to go to production:
- Switch Paystack to **Live** keys
- Add your `asolink.ng` domain in Vercel → Settings → Domains
- Update `NEXT_PUBLIC_APP_URL` to `https://asolink.ng`
