import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-surface">
      <nav className="bg-white border-b border-border">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link href="/" className="font-display text-xl font-bold text-brand-green">
            Aso<span className="text-brand-gold">Link</span>
          </Link>
          <Link href="/" className="text-sm text-text-muted hover:text-text">← Back</Link>
        </div>
      </nav>

      <div className="max-w-4xl mx-auto px-4 py-12 prose prose-sm">
        <h1 className="font-display text-4xl font-bold text-text mb-2">Privacy Policy</h1>
        <p className="text-text-muted mb-10">Last updated: January 2025</p>

        <div className="space-y-8 text-text-muted leading-relaxed">
          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">1. Information We Collect</h2>
            <p><strong className="text-text">From Hosts (Event Creators):</strong></p>
            <ul className="list-disc pl-5 mt-2 space-y-1">
              <li>Full name, email address, phone number</li>
              <li>Bank Verification Number (BVN) — encrypted at rest using AES-256</li>
              <li>Bank account details (for payouts)</li>
              <li>Event details and fabric images you upload</li>
            </ul>
            <p className="mt-4"><strong className="text-text">From Guests (Fabric Buyers):</strong></p>
            <ul className="list-disc pl-5 mt-2 space-y-1">
              <li>Name and phone number (provided during checkout)</li>
              <li>WhatsApp number (for delivery notifications)</li>
              <li>Delivery address (if delivery option is selected)</li>
              <li>Payment information is processed directly by Paystack — we never see your card details</li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">2. How We Use Your Information</h2>
            <ul className="list-disc pl-5 space-y-1">
              <li>To process Aso-Ebi payments and coordinate orders</li>
              <li>To verify host identity (BVN) as required for financial services in Nigeria</li>
              <li>To send SMS receipts and order notifications via Termii</li>
              <li>To facilitate payouts to host bank accounts via Paystack</li>
              <li>To resolve disputes between hosts and guests</li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">3. BVN Security</h2>
            <p>Your Bank Verification Number (BVN) is extremely sensitive. We protect it by:</p>
            <ul className="list-disc pl-5 mt-2 space-y-1">
              <li>Encrypting it at rest using AES-256-GCM with a unique key per entry</li>
              <li>Never logging it to application logs or consoles</li>
              <li>Never transmitting it to third parties except for identity verification</li>
              <li>Using only a cryptographic hash for duplicate detection — never the raw number</li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">4. Data Sharing</h2>
            <p>We share your data only with:</p>
            <ul className="list-disc pl-5 mt-2 space-y-1">
              <li><strong className="text-text">Paystack</strong> — payment processing and identity verification</li>
              <li><strong className="text-text">Supabase</strong> — secure database hosting (servers in EU)</li>
              <li><strong className="text-text">Termii</strong> — SMS notifications (Nigerian provider)</li>
            </ul>
            <p className="mt-3">We do not sell your personal data to any third party.</p>
          </section>

          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">5. Data Retention</h2>
            <p>
              We retain your account data for as long as your account is active. Order records are
              retained for 7 years as required by Nigerian financial regulations. You may request
              deletion of your account by contacting us at{" "}
              <a href="mailto:privacy@asolink.ng" className="text-brand-green hover:underline">
                privacy@asolink.ng
              </a>.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">6. Your Rights</h2>
            <p>You have the right to:</p>
            <ul className="list-disc pl-5 mt-2 space-y-1">
              <li>Access the personal data we hold about you</li>
              <li>Correct inaccurate data</li>
              <li>Request deletion of your account and personal data</li>
              <li>Object to processing of your personal data</li>
            </ul>
            <p className="mt-3">
              To exercise these rights, email{" "}
              <a href="mailto:privacy@asolink.ng" className="text-brand-green hover:underline">
                privacy@asolink.ng
              </a>.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">7. Contact Us</h2>
            <p>
              AsoLink · Lagos, Nigeria ·{" "}
              <a href="mailto:privacy@asolink.ng" className="text-brand-green hover:underline">
                privacy@asolink.ng
              </a>
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
