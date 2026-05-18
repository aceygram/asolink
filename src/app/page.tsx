"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import {
  Link2,
  ShoppingBag,
  CreditCard,
  Truck,
  CheckCircle,
  Star,
  ArrowRight,
  Smartphone,
  Shield,
  Zap,
  ChevronDown,
} from "lucide-react";

// ── Countdown Hook ────────────────────────────────────────
function useCountdown() {
  const [time, setTime] = useState({ hours: 2, minutes: 47, seconds: 23 });
  useEffect(() => {
    const interval = setInterval(() => {
      setTime((prev) => {
        let { hours, minutes, seconds } = prev;
        seconds--;
        if (seconds < 0) { seconds = 59; minutes--; }
        if (minutes < 0) { minutes = 59; hours--; }
        if (hours < 0) { hours = 2; minutes = 47; seconds = 23; }
        return { hours, minutes, seconds };
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);
  return time;
}

// ── Animated counter ──────────────────────────────────────
function AnimatedStat({ value, label }: { value: string; label: string }) {
  return (
    <div className="text-center">
      <div className="font-display text-3xl md:text-4xl font-bold text-brand-green">{value}</div>
      <div className="text-sm text-text-muted mt-1">{label}</div>
    </div>
  );
}

// ── Testimonial card ──────────────────────────────────────
function Testimonial({ name, role, text, emoji }: { name: string; role: string; text: string; emoji: string }) {
  return (
    <div className="card p-6 flex flex-col gap-4">
      <div className="text-3xl">{emoji}</div>
      <p className="text-text-muted leading-relaxed">&ldquo;{text}&rdquo;</p>
      <div>
        <div className="font-semibold text-text">{name}</div>
        <div className="text-sm text-text-muted">{role}</div>
      </div>
      <div className="flex gap-1">
        {[...Array(5)].map((_, i) => (
          <Star key={i} size={14} className="fill-brand-gold text-brand-gold" />
        ))}
      </div>
    </div>
  );
}

// ── Pricing Card ──────────────────────────────────────────
function PricingCard({
  name, price, period, features, cta, highlight, badge,
}: {
  name: string; price: string; period: string; features: string[];
  cta: string; highlight?: boolean; badge?: string;
}) {
  return (
    <div
      className={`rounded-2xl p-8 flex flex-col gap-6 relative ${
        highlight
          ? "bg-brand-green text-white shadow-green"
          : "bg-white border border-border"
      }`}
    >
      {badge && (
        <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-brand-gold text-white text-xs font-bold px-3 py-1 rounded-full">
          {badge}
        </span>
      )}
      <div>
        <div className={`text-sm font-medium mb-2 ${highlight ? "text-white/70" : "text-text-muted"}`}>{name}</div>
        <div className="flex items-end gap-1">
          <span className="font-display text-4xl font-bold">{price}</span>
          <span className={`text-sm mb-2 ${highlight ? "text-white/70" : "text-text-muted"}`}>{period}</span>
        </div>
      </div>
      <ul className="flex flex-col gap-3 flex-1">
        {features.map((f) => (
          <li key={f} className="flex items-start gap-2">
            <CheckCircle size={16} className={`mt-0.5 shrink-0 ${highlight ? "text-white/80" : "text-brand-green"}`} />
            <span className={`text-sm ${highlight ? "text-white/90" : "text-text-muted"}`}>{f}</span>
          </li>
        ))}
      </ul>
      <Link
        href="/signup"
        className={`text-center font-semibold py-3 px-6 rounded-xl transition-all active:scale-95 ${
          highlight
            ? "bg-white text-brand-green hover:bg-white/90"
            : "bg-brand-green text-white hover:bg-brand-green-light"
        }`}
      >
        {cta}
      </Link>
    </div>
  );
}

// ── Main Landing Page ─────────────────────────────────────
export default function LandingPage() {
  const countdown = useCountdown();

  return (
    <div className="min-h-screen bg-surface">
      {/* ── Nav ────────────────────────────────────────── */}
      <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-border">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href="/" className="font-display text-xl font-bold text-brand-green">
            Aso<span className="text-brand-gold">Link</span>
          </Link>
          <div className="hidden md:flex items-center gap-6">
            <Link href="#how-it-works" className="text-sm text-text-muted hover:text-text transition-colors">How it works</Link>
            <Link href="#pricing" className="text-sm text-text-muted hover:text-text transition-colors">Pricing</Link>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/login" className="text-sm font-medium text-text-muted hover:text-text">Log in</Link>
            <Link href="/signup" className="btn-primary text-sm py-2 px-4">
              Start Free
            </Link>
          </div>
        </div>
      </nav>

      {/* ── Hero ───────────────────────────────────────── */}
      <section className="relative overflow-hidden adire-pattern">
        <div className="max-w-6xl mx-auto px-4 pt-20 pb-24 md:pt-32 md:pb-40">
          <div className="max-w-3xl">
            {/* Badge */}
            <div className="inline-flex items-center gap-2 bg-brand-green/10 text-brand-green text-sm font-medium px-4 py-2 rounded-full mb-6">
              <Zap size={14} className="fill-brand-green" />
              Trusted by 2,000+ Nigerian event hosts
            </div>

            {/* Headline */}
            <h1 className="font-display text-4xl md:text-6xl font-bold text-text leading-[1.1] mb-6">
              Stop chasing people for{" "}
              <span className="text-brand-green relative">
                Aso-Ebi money
                <svg className="absolute -bottom-2 left-0 w-full" viewBox="0 0 200 10" fill="none">
                  <path d="M0 5 Q100 0 200 5" stroke="#C8952A" strokeWidth="3" strokeLinecap="round"/>
                </svg>
              </span>
            </h1>

            <p className="text-lg md:text-xl text-text-muted leading-relaxed mb-10 max-w-xl">
              Create your event, share a link, collect payments automatically. 
              No more WhatsApp spreadsheets. No more manual bank transfers.
            </p>

            <div className="flex flex-col sm:flex-row gap-3">
              <Link href="/signup" className="btn-primary text-base inline-flex items-center justify-center gap-2">
                Create Your First Event <ArrowRight size={18} />
              </Link>
              <Link href="#how-it-works" className="btn-secondary text-base inline-flex items-center justify-center gap-2">
                See how it works <ChevronDown size={18} />
              </Link>
            </div>
          </div>

          {/* Live preview card */}
          <div className="absolute right-4 bottom-0 hidden lg:block w-80 translate-y-12">
            <div className="card p-5 shadow-card-hover">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <div className="font-semibold text-sm text-text">Amaka & Tunde Wedding</div>
                  <div className="text-xs text-text-muted mt-0.5">16 Dec 2025 · Lagos</div>
                </div>
                <div className="w-12 h-12 bg-brand-green/10 rounded-xl flex items-center justify-center text-xl">👗</div>
              </div>
              <div className="bg-surface-2 rounded-xl p-4 mb-4">
                <div className="text-xs text-text-muted mb-1">Price per unit</div>
                <div className="font-display text-2xl font-bold text-text">₦15,000</div>
              </div>
              <div className="flex gap-2 mb-4">
                {["S", "M", "L", "XL"].map((s) => (
                  <button key={s} className={`flex-1 py-2 rounded-lg text-xs font-medium border transition-all ${s === "M" ? "bg-brand-green text-white border-brand-green" : "border-border text-text-muted"}`}>{s}</button>
                ))}
              </div>
              <div className="flex items-center gap-2 p-3 bg-amber-50 rounded-xl mb-4">
                <span className="text-amber-500 text-sm">⏰</span>
                <span className="text-xs text-amber-700 font-medium">
                  {countdown.hours.toString().padStart(2, "0")}:
                  {countdown.minutes.toString().padStart(2, "0")}:
                  {countdown.seconds.toString().padStart(2, "0")} left
                </span>
              </div>
              <button className="w-full btn-primary text-sm py-2.5">Pay with Paystack →</button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Stats ──────────────────────────────────────── */}
      <section className="bg-white border-y border-border">
        <div className="max-w-6xl mx-auto px-4 py-12 grid grid-cols-2 md:grid-cols-4 gap-8">
          <AnimatedStat value="₦840M+" label="Payments processed" />
          <AnimatedStat value="12,000+" label="Orders fulfilled" />
          <AnimatedStat value="2,000+" label="Events hosted" />
          <AnimatedStat value="99.8%" label="Uptime" />
        </div>
      </section>

      {/* ── How it works ───────────────────────────────── */}
      <section id="how-it-works" className="py-24 max-w-6xl mx-auto px-4">
        <div className="text-center mb-16">
          <div className="text-sm font-medium text-brand-green mb-3">SIMPLE PROCESS</div>
          <h2 className="font-display text-3xl md:text-4xl font-bold text-text">
            From chaos to clarity in 4 steps
          </h2>
        </div>

        <div className="grid md:grid-cols-4 gap-6">
          {[
            { icon: Link2, step: "01", title: "Create your event", desc: "Add fabric photo, price, sizes, and deadline. Takes 3 minutes." },
            { icon: Smartphone, step: "02", title: "Share your link", desc: "Drop the link in WhatsApp, Instagram, or wherever your guests are." },
            { icon: CreditCard, step: "03", title: "Collect payments", desc: "Guests pay securely via card, bank transfer, or USSD." },
            { icon: Truck, step: "04", title: "Deliver & get paid", desc: "We release funds to your account after delivery confirmation." },
          ].map(({ icon: Icon, step, title, desc }) => (
            <div key={step} className="relative">
              <div className="card p-6 h-full">
                <div className="text-xs font-bold text-brand-gold mb-4">{step}</div>
                <div className="w-12 h-12 bg-brand-green/10 rounded-2xl flex items-center justify-center mb-4">
                  <Icon size={22} className="text-brand-green" />
                </div>
                <h3 className="font-semibold text-text mb-2">{title}</h3>
                <p className="text-sm text-text-muted leading-relaxed">{desc}</p>
              </div>
              {step !== "04" && (
                <div className="hidden md:block absolute top-1/2 -right-3 -translate-y-1/2 z-10">
                  <ArrowRight size={20} className="text-brand-gold" />
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* ── Features ───────────────────────────────────── */}
      <section className="bg-surface-2 py-24">
        <div className="max-w-6xl mx-auto px-4">
          <div className="grid md:grid-cols-3 gap-8">
            {[
              { icon: Shield, title: "Secure Escrow", desc: "Funds are held safely until your guests receive their fabric. No more dispute drama.", color: "text-blue-500 bg-blue-50" },
              { icon: Zap, title: "Instant Notifications", desc: "Guests get SMS receipts the moment payment clears. You get an alert too.", color: "text-amber-500 bg-amber-50" },
              { icon: ShoppingBag, title: "Order Dashboard", desc: "See every order, payment status, size breakdown, and delivery request in one place.", color: "text-green-600 bg-green-50" },
            ].map(({ icon: Icon, title, desc, color }) => (
              <div key={title} className="card p-6">
                <div className={`w-10 h-10 rounded-xl ${color} flex items-center justify-center mb-4`}>
                  <Icon size={20} />
                </div>
                <h3 className="font-semibold text-text mb-2">{title}</h3>
                <p className="text-sm text-text-muted leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Pricing ────────────────────────────────────── */}
      <section id="pricing" className="py-24 max-w-6xl mx-auto px-4">
        <div className="text-center mb-16">
          <div className="text-sm font-medium text-brand-green mb-3">PRICING</div>
          <h2 className="font-display text-3xl md:text-4xl font-bold text-text">Simple, transparent pricing</h2>
          <p className="text-text-muted mt-3">No hidden fees. No surprises.</p>
        </div>

        <div className="grid md:grid-cols-3 gap-6 max-w-4xl mx-auto">
          <PricingCard
            name="Free"
            price="₦0"
            period="/month"
            features={[
              "1 active event at a time",
              "3% platform fee",
              "Card, transfer & USSD payments",
              "SMS notifications",
              "Manual payout (24h)",
            ]}
            cta="Start for free"
          />
          <PricingCard
            name="Premium"
            price="₦3,000"
            period="/month"
            badge="Most popular"
            features={[
              "Unlimited active events",
              "2.5% platform fee",
              "Instant payouts (2 hours)",
              "WhatsApp reminders to guests",
              "Priority support",
            ]}
            cta="Go Premium"
            highlight
          />
          <PricingCard
            name="Pro"
            price="₦8,000"
            period="/month"
            features={[
              "Everything in Premium",
              "2% platform fee",
              "Dedicated account manager",
              "White-label option",
              "Vendor partnerships",
            ]}
            cta="Go Pro"
          />
        </div>
      </section>

      {/* ── Testimonials ───────────────────────────────── */}
      <section className="bg-surface-2 py-24">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center mb-12">
            <h2 className="font-display text-3xl font-bold text-text">What hosts are saying</h2>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            <Testimonial
              emoji="💃"
              name="Chioma Okafor"
              role="Bride, Lagos"
              text="I used to spend hours following up people on WhatsApp. With AsoLink, everyone paid within 2 days and I had a clear count. Life-changing!"
            />
            <Testimonial
              emoji="🎊"
              name="Adaeze Nwosu"
              role="Event Planner, Abuja"
              text="Managing 8 events per month used to be madness. AsoLink makes it feel like running 1. My clients are so impressed."
            />
            <Testimonial
              emoji="👑"
              name="Folake Williams"
              role="Mother of the Bride, Port Harcourt"
              text="Simple, fast and the customer service is excellent. The payout was in my account the same day. Will use AsoLink for every event from now."
            />
          </div>
        </div>
      </section>

      {/* ── CTA ────────────────────────────────────────── */}
      <section className="py-24 max-w-6xl mx-auto px-4 text-center">
        <div className="bg-brand-green rounded-3xl p-12 md:p-16 adire-pattern">
          <h2 className="font-display text-3xl md:text-4xl font-bold text-white mb-4">
            Ready to simplify your Aso-Ebi?
          </h2>
          <p className="text-white/80 text-lg mb-8">
            Join 2,000+ hosts who&apos;ve stopped chasing Aso-Ebi money.
          </p>
          <Link href="/signup" className="inline-flex items-center gap-2 bg-white text-brand-green font-bold py-4 px-8 rounded-xl hover:bg-white/95 transition-all active:scale-95 text-lg">
            Create your first event <ArrowRight size={20} />
          </Link>
          <p className="text-white/60 text-sm mt-4">Free forever. No credit card required.</p>
        </div>
      </section>

      {/* ── Footer ─────────────────────────────────────── */}
      <footer className="border-t border-border bg-white">
        <div className="max-w-6xl mx-auto px-4 py-12">
          <div className="grid md:grid-cols-4 gap-8 mb-8">
            <div>
              <Link href="/" className="font-display text-xl font-bold text-brand-green mb-3 block">
                Aso<span className="text-brand-gold">Link</span>
              </Link>
              <p className="text-sm text-text-muted leading-relaxed">
                Making Aso-Ebi coordination effortless for Nigerians everywhere.
              </p>
            </div>
            <div>
              <div className="font-semibold text-text text-sm mb-3">Product</div>
              <ul className="space-y-2 text-sm text-text-muted">
                <li><Link href="#how-it-works" className="hover:text-text">How it works</Link></li>
                <li><Link href="#pricing" className="hover:text-text">Pricing</Link></li>
                <li><Link href="/signup" className="hover:text-text">Sign up</Link></li>
                <li><Link href="/find-order" className="hover:text-text">Find my order</Link></li>
              </ul>
            </div>
            <div>
              <div className="font-semibold text-text text-sm mb-3">Legal</div>
              <ul className="space-y-2 text-sm text-text-muted">
                <li><Link href="/privacy" className="hover:text-text">Privacy Policy</Link></li>
                <li><Link href="/terms" className="hover:text-text">Terms of Service</Link></li>
              </ul>
            </div>
            <div>
              <div className="font-semibold text-text text-sm mb-3">Support</div>
              <ul className="space-y-2 text-sm text-text-muted">
                <li><a href="mailto:hello@asolink.ng" className="hover:text-text">hello@asolink.ng</a></li>
                <li><a href="https://wa.me/2349000000000" className="hover:text-text">WhatsApp Support</a></li>
              </ul>
            </div>
          </div>
          <div className="border-t border-border pt-6 flex flex-col md:flex-row justify-between items-center gap-3">
            <p className="text-sm text-text-muted">© 2025 AsoLink. All rights reserved.</p>
            <p className="text-xs text-text-muted">Powered by Paystack · Secured by Supabase</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
