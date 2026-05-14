import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms of Service" };

export default function TermsPage() {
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

      <div className="max-w-4xl mx-auto px-4 py-12">
        <h1 className="font-display text-4xl font-bold text-text mb-2">Terms of Service</h1>
        <p className="text-text-muted mb-10">Last updated: January 2025</p>

        <div className="space-y-8 text-text-muted leading-relaxed">
          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">1. Acceptance of Terms</h2>
            <p>
              By accessing or using AsoLink (&quot;the Platform&quot;), you agree to be bound by these Terms
              of Service. If you do not agree, do not use the Platform.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">2. The Service</h2>
            <p>
              AsoLink provides a platform for event hosts to collect Aso-Ebi fabric payments from
              guests. We act as a payment coordination service, not as a fabric vendor, delivery
              company, or financial institution.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">3. Host Responsibilities</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>You must provide accurate identity and bank account information during verification.</li>
              <li>You are responsible for delivering fabric to guests who have paid.</li>
              <li>You must not create fraudulent events or misrepresent fabric details.</li>
              <li>You must honour the price and deadline advertised on your event page.</li>
              <li>Payouts are released after guest receipt confirmation or 14 days post-deadline.</li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">4. Guest Responsibilities</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>Payments are made directly through Paystack and are subject to Paystack&apos;s terms.</li>
              <li>You must confirm receipt of fabric within 7 days of collection to release payment to the host.</li>
              <li>Disputes must be raised within 7 days of the event deadline.</li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">5. Escrow &amp; Payments</h2>
            <p>
              Funds collected from guests are held in escrow via Paystack until one of the following
              occurs: (a) the guest marks their order as received, (b) 14 days pass after the event
              deadline without a dispute, or (c) an admin resolves a dispute in the host&apos;s favour.
            </p>
            <p className="mt-3">
              AsoLink charges a platform fee on each transaction (3% on Free tier, 2.5% on Premium,
              2% on Pro). This fee covers payment processing, fraud protection, and platform maintenance.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">6. Prohibited Activities</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>Creating events for non-existent or fraudulent fabric orders</li>
              <li>Providing false BVN or bank account details</li>
              <li>Attempting to circumvent the escrow mechanism</li>
              <li>Using the platform for money laundering or other illegal activities</li>
              <li>Harassment of other users or AsoLink staff</li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">7. Limitation of Liability</h2>
            <p>
              AsoLink is not liable for losses arising from: fabric quality disputes, delayed delivery
              by hosts, Paystack service outages, or force majeure events. Our maximum liability in any
              circumstance is limited to the platform fee collected on the relevant transaction.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">8. Termination</h2>
            <p>
              We may suspend or terminate accounts that violate these terms. Hosts whose accounts are
              terminated will receive any outstanding cleared balance minus any outstanding fees or
              refunds owed to guests.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">9. Governing Law</h2>
            <p>
              These terms are governed by the laws of the Federal Republic of Nigeria. Any disputes
              shall be resolved in Lagos State courts.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-bold text-text mb-3">10. Contact</h2>
            <p>
              Questions about these terms? Email us at{" "}
              <a href="mailto:legal@asolink.ng" className="text-brand-green hover:underline">
                legal@asolink.ng
              </a>
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
