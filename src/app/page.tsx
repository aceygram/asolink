"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";

import Logo from "@/components/Logo";
import {
  ArrowRight, MessageCircle, X, Link2, Share2, CreditCard,
  CheckCircle, Clock, Truck, Star, Quote, Check,
  Banknote, Smartphone, ShieldCheck, ChevronDown,
  Users, Heart, Mail, Bell,
} from "lucide-react";

// ── WhatsApp SVG icon (not in lucide) ────────────────────
function WhatsAppIcon({ size = 20, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
    </svg>
  );
}

// ── Animated counter on scroll ───────────────────────────
function AnimatedStat({ value, suffix, label, duration = 2000 }: {
  value: number; suffix: string; label: string; duration?: number;
}) {
  const [count, setCount] = useState(0);
  const [visible, setVisible] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVisible(true); obs.disconnect(); } }, { threshold: 0.1 });
    if (ref.current) obs.observe(ref.current);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let startTime: number;
    const animate = (ts: number) => {
      if (!startTime) startTime = ts;
      const progress = Math.min((ts - startTime) / duration, 1);
      setCount(Math.floor(progress * value));
      if (progress < 1) requestAnimationFrame(animate);
    };
    requestAnimationFrame(animate);
  }, [visible, value, duration]);

  return (
    <div ref={ref} className="text-center">
      <div className="font-display text-4xl md:text-5xl font-bold text-white mb-2">
        {count.toLocaleString()}{suffix}
      </div>
      <p className="text-white/75 text-sm md:text-base">{label}</p>
    </div>
  );
}

// ── Countdown hook ────────────────────────────────────────
function useCountdown() {
  const [t, setT] = useState({ h: 2, m: 47, s: 23 });
  useEffect(() => {
    const id = setInterval(() => {
      setT((p) => {
        let { h, m, s } = p;
        s--; if (s < 0) { s = 59; m--; } if (m < 0) { m = 59; h--; } if (h < 0) { h = 2; m = 47; s = 23; }
        return { h, m, s };
      });
    }, 1000);
    return () => clearInterval(id);
  }, []);
  return t;
}

// ── NAVBAR ────────────────────────────────────────────────
const NAV_LINKS = [
  { href: "#how-it-works", label: "How it Works" },
  { href: "#pricing",      label: "Pricing" },
  { href: "#testimonials", label: "Testimonials" },
  { href: "/find-order",   label: "Find my order" },
];

function Navbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const fn = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", fn);
    return () => window.removeEventListener("scroll", fn);
  }, []);

  // Lock body scroll while menu is open
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <>
      {/* ── Top bar ──────────────────────────────────── */}
      <nav className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 ${
        scrolled || open
          ? "bg-white/98 backdrop-blur-md shadow-sm border-b border-border"
          : "bg-transparent"
      }`}>
        <div className="max-w-6xl mx-auto px-4">
          <div className="flex items-center justify-between h-16">
            <Logo href="/" size="md" />

            {/* Desktop nav links */}
            <div className="hidden md:flex items-center gap-7">
              {NAV_LINKS.map(({ href, label }) => (
                <a key={href} href={href}
                  className="text-sm text-text-muted hover:text-text transition-colors font-medium">
                  {label}
                </a>
              ))}
            </div>

            {/* Desktop CTA */}
            <div className="hidden md:flex items-center gap-3">
              <Link href="/login"
                className="text-sm font-medium text-text-muted hover:text-text px-3 py-2 rounded-xl transition-colors">
                Log in
              </Link>
              <Link href="/signup"
                className="btn-primary text-sm py-2 px-5 flex items-center gap-2">
                <ArrowRight size={16} /> Get started free
              </Link>
            </div>

            {/* Hamburger */}
            <button
              onClick={() => setOpen((o) => !o)}
              aria-label={open ? "Close menu" : "Open menu"}
              className="md:hidden relative w-10 h-10 flex items-center justify-center rounded-xl hover:bg-surface-2 transition-colors">
              {/* Animated three-line → X morph */}
              <span className={`absolute block w-5 h-0.5 bg-text rounded-full transition-all duration-200 ${open ? "rotate-45 translate-y-0" : "-translate-y-1.5"}`} />
              <span className={`absolute block w-5 h-0.5 bg-text rounded-full transition-all duration-200 ${open ? "opacity-0 scale-x-0" : "opacity-100"}`} />
              <span className={`absolute block w-5 h-0.5 bg-text rounded-full transition-all duration-200 ${open ? "-rotate-45 translate-y-0" : "translate-y-1.5"}`} />
            </button>
          </div>
        </div>
      </nav>

      {/* ── Mobile full-screen menu ───────────────────── */}
      {/* Backdrop */}
      <div
        onClick={close}
        className={`md:hidden fixed inset-0 z-40 bg-black/40 backdrop-blur-sm transition-opacity duration-200 ${
          open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      />

      {/* Slide-down panel */}
      <div className={`md:hidden fixed top-16 inset-x-0 z-40 bg-white border-b border-border shadow-xl transition-all duration-300 ease-out ${
        open
          ? "opacity-100 translate-y-0 pointer-events-auto"
          : "opacity-0 -translate-y-4 pointer-events-none"
      }`}>
        <div className="max-w-6xl mx-auto px-4 py-3 pb-6">

          {/* Nav links */}
          <nav className="mb-4">
            {NAV_LINKS.map(({ href, label }) => (
              <a
                key={href}
                href={href}
                onClick={close}
                className="flex items-center justify-between w-full py-4 border-b border-border/60 text-base font-medium text-text hover:text-brand-green transition-colors group">
                {label}
                <ArrowRight size={16} className="text-text-muted group-hover:text-brand-green transition-colors" />
              </a>
            ))}
          </nav>

          {/* Auth CTAs */}
          <div className="flex flex-col gap-3 pt-2">
            <Link
              href="/signup"
              onClick={close}
              className="btn-primary w-full flex items-center justify-center gap-2 py-4 text-base">
              <ArrowRight size={18} /> Get started free
            </Link>
            <Link
              href="/login"
              onClick={close}
              className="btn-secondary w-full flex items-center justify-center py-4 text-base">
              Log in
            </Link>
          </div>

          {/* Quick links */}
          <div className="flex items-center justify-center gap-5 pt-5 mt-3 border-t border-border/60">
            <a href="https://wa.me/2348064046370" target="_blank" rel="noopener noreferrer"
              onClick={close}
              className="flex items-center gap-1.5 text-xs text-text-muted hover:text-[#25D366] transition-colors">
              <WhatsAppIcon size={14} /> WhatsApp us
            </a>
            <span className="text-border">|</span>
            <Link href="/find-order" onClick={close}
              className="text-xs text-text-muted hover:text-brand-green transition-colors">
              Find my order
            </Link>
            <span className="text-border">|</span>
            <a href="mailto:hello@asolink.ng" onClick={close}
              className="flex items-center gap-1.5 text-xs text-text-muted hover:text-text transition-colors">
              <Mail size={13} /> Email us
            </a>
          </div>
        </div>
      </div>
    </>
  );
}

// ── HERO ──────────────────────────────────────────────────
function Hero() {
  const t = useCountdown();
  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <section className="relative min-h-screen flex items-center pt-16 overflow-hidden">
      {/* Adire pattern background */}
      <div className="absolute inset-0 bg-surface adire-pattern" />
      {/* Radial gradient overlay */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(13,110,75,0.12)_0%,_transparent_60%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_left,_rgba(200,149,42,0.08)_0%,_transparent_60%)]" />

      <div className="relative max-w-6xl mx-auto px-4 pt-8 pb-16 md:py-20 w-full">
        <div className="grid lg:grid-cols-2 gap-12 items-center">

          {/* Left — copy */}
          <div className="text-center lg:text-left order-2 lg:order-1">
            {/* Badge */}
            <div className="inline-flex items-center gap-2 bg-brand-green/10 text-brand-green text-sm font-semibold px-4 py-2 rounded-full mb-6 border border-brand-green/20">
              <WhatsAppIcon size={16} className="text-[#25D366]" />
              Built for WhatsApp sharing
            </div>

            <h1 className="font-display text-4xl md:text-5xl lg:text-6xl font-bold text-text leading-[1.1] mb-6">
              Collect Aso-Ebi Money.{" "}
              <span className="text-brand-green relative inline-block">
                Not Headaches.
                <svg className="absolute -bottom-1 left-0 w-full" viewBox="0 0 300 8" fill="none">
                  <path d="M0 4 Q75 0 150 4 Q225 8 300 4" stroke="#C8952A" strokeWidth="3" strokeLinecap="round" fill="none"/>
                </svg>
              </span>
            </h1>

            <p className="text-lg md:text-xl text-text-muted leading-relaxed mb-8 max-w-xl mx-auto lg:mx-0">
              Share one link on WhatsApp. Your guests pick their sizes, pay instantly via card, transfer or USSD — and you track everything in real time. No more spreadsheets, no more chasing.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 justify-center lg:justify-start">
              <Link href="/signup" className="btn-primary text-base py-4 px-8 flex items-center justify-center gap-2">
                Create your event free <ArrowRight size={20} />
              </Link>
              <a href="#how-it-works" className="btn-secondary text-base py-4 px-8 flex items-center justify-center gap-2">
                <ChevronDown size={20} /> See how it works
              </a>
            </div>

            <p className="text-xs text-text-muted mt-5 flex items-center justify-center lg:justify-start gap-1">
              <ShieldCheck size={14} className="text-brand-green" />
              No signup required to view your event — free for basic use
            </p>
          </div>

          {/* Right — bride image + floating cards */}
          <div className="relative order-1 lg:order-2">
            <div className="relative aspect-[4/5] max-h-[550px] max-w-xs mx-auto lg:max-w-none">
              {/* Glow blobs */}
              <div className="absolute -top-6 -left-6 w-32 h-32 bg-brand-green/20 rounded-full blur-3xl" />
              <div className="absolute -bottom-6 -right-6 w-40 h-40 bg-brand-gold/20 rounded-full blur-3xl" />

              {/* Main bride image */}
              <div className="relative rounded-3xl overflow-hidden shadow-2xl border-4 border-white ring-1 ring-brand-green/20 max-w-md mx-auto">
                <div className="absolute inset-0 bg-gradient-to-br from-brand-green/20 to-brand-gold/10 flex items-end justify-center pb-6">
                  <Image 
                    src="/images/hero-bride.jpg" 
                    alt="Happy Nigerian bride in Aso-Ebi" 
                    fill 
                    className="object-cover" 
                    priority 
                  />
                </div>
                <div className="aspect-[4/5] max-h-[550px]" />
              </div>

              {/* Floating card — payment received */}
              <div className="absolute -left-8 md:-left-20 top-1/8 bg-white rounded-2xl shadow-card-hover p-2 md:p-3.5 border border-border animate-pulse">
                <div className="flex items-center gap-3">
                  <div className="w-10 sm:w-8 h-10 sm:h-8 bg-brand-green/15 rounded-full flex items-center justify-center shrink-0">
                    <Banknote size={18} className="text-brand-green" />
                  </div>
                  <div>
                    <p className="text-xs text-text-muted">Payment received</p>
                    <p className="font-bold text-text">₦25,000</p>
                  </div>
                </div>
              </div>

              {/* Floating card — WhatsApp shared */}
              <div className="absolute -right-8 md:-right-20 bottom-1/8 bg-white rounded-2xl shadow-card-hover p-2 md:p-3.5 border border-border">
                <div className="flex items-center gap-3">
                  <div className="w-10 sm:w-8 h-10 sm:h-8 bg-[#25D366]/15 rounded-full flex items-center justify-center shrink-0">
                    <WhatsAppIcon size={18} className="text-[#25D366]" />
                  </div>
                  <div>
                    <p className="text-xs text-text-muted">Shared via WhatsApp</p>
                    <p className="font-bold text-text">12 guests paid</p>
                  </div>
                </div>
              </div>

              {/* Floating card — countdown */}
              <div className="absolute left-1/2 -translate-x-1/2 -bottom-5 bg-amber-50 border border-amber-200 rounded-2xl px-3 py-2.5 whitespace-nowrap shadow-card">
                <div className="flex items-center gap-2">
                  <Clock size={16} className="text-amber-600 shrink-0" />
                  <span className="text-xs text-amber-700 font-semibold">
                    {pad(t.h)}:{pad(t.m)}:{pad(t.s)} left to pay
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ── STATS ─────────────────────────────────────────────────
function Stats() {
  const items = [
    { value: 5000, suffix: "+", label: "Weddings Powered" },
    { value: 840, suffix: "M+", label: "Naira Collected" },
    { value: 98, suffix: "%", label: "Payment Success Rate" },
    { value: 24, suffix: "hrs", label: "Average Collection Time" },
  ];
  return (
    <section className="py-16 bg-brand-green">
      <div className="max-w-6xl mx-auto px-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8 md:gap-12">
          {items.map((s) => <AnimatedStat key={s.label} {...s} />)}
        </div>
      </div>
    </section>
  );
}

// ── HOW IT WORKS ──────────────────────────────────────────
function HowItWorks() {
  const steps = [
    {
      icon: Link2,
      step: "01",
      title: "Create your event link",
      desc: "Set up your Aso-Ebi in minutes — upload the fabric photo, set price and sizes, add a deadline. Your shareable link is ready instantly.",
    },
    {
      icon: Share2,
      step: "02",
      title: "Share on WhatsApp",
      desc: "Drop your link in the wedding group chat. Guests click, pick their size and pay — all without leaving their phone.",
    },
    {
      icon: CreditCard,
      step: "03",
      title: "Collect payments",
      desc: "Guests pay via card, bank transfer or USSD. Every payment is confirmed by Email or SMS receipt immediately — no delays.",
    },
    {
      icon: Truck,
      step: "04",
      title: "Deliver and get paid",
      desc: "Mark fabric as dispatched, guests confirm receipt, funds land in your bank account. Export the full order list for your tailor.",
    },
  ];

  return (
    <section id="how-it-works" className="py-20 md:py-28 bg-surface-2">
      <div className="max-w-6xl mx-auto px-4">
        <div className="text-center mb-14">
          <div className="text-sm font-bold text-brand-green uppercase tracking-widest mb-3">How it works</div>
          <h2 className="font-display text-3xl md:text-4xl lg:text-5xl font-bold text-text mb-4">
            Three Minutes. One Link.{" "}
            <span className="text-brand-green">Zero Stress.</span>
          </h2>
          <p className="text-text-muted text-lg max-w-2xl mx-auto">
            No more endless WhatsApp messages asking who has paid. Let AsoLink handle the heavy lifting.
          </p>
        </div>

        <div className="grid md:grid-cols-4 gap-5">
          {steps.map(({ icon: Icon, step, title, desc }, i) => (
            <div key={step} className="relative">
              <div className="bg-white rounded-2xl p-7 h-full border border-border shadow-sm hover:shadow-card-hover transition-all">
                <div className="flex items-center gap-3 mb-5">
                  <div className="w-12 h-12 bg-brand-green/10 rounded-2xl flex items-center justify-center shrink-0">
                    <Icon size={22} className="text-brand-green" />
                  </div>
                  <span className="font-display text-4xl font-bold text-brand-gold/60">{step}</span>
                </div>
                <h3 className="font-display text-lg font-bold text-text mb-2">{title}</h3>
                <p className="text-text-muted text-sm leading-relaxed">{desc}</p>
              </div>
              {/* Connector arrow */}
              {i < steps.length - 1 && (
                <div className="hidden md:flex absolute top-1/2 -right-3 -translate-y-1/2 z-10 w-6 h-6 bg-white border border-border rounded-full items-center justify-center shadow-sm">
                  <ArrowRight size={12} className="text-brand-gold" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── WHATSAPP SECTION ──────────────────────────────────────
function WhatsAppSection() {
  const features = [
    { icon: Share2, text: "One-tap link sharing to any WhatsApp group" },
    { icon: Smartphone, text: "Guests pay from their phones — no app download needed" },
    { icon: MessageCircle, text: "Instant WhatsApp receipt sent to guest after payment" },
    { icon: Bell, text: "Automatic payment reminders 24h before deadline" },
    { icon: Users, text: "Track exactly who paid and who still owes" },
  ];

  return (
    <section className="py-20 md:py-28 bg-white overflow-hidden">
      <div className="max-w-6xl mx-auto px-4">
        <div className="grid lg:grid-cols-2 gap-16 items-center">
          {/* Phone mockup */}
          <div className="relative flex justify-center order-2 lg:order-1">
            {/* Glow */}
            <div className="absolute inset-0 bg-[#25D366]/10 rounded-full blur-3xl scale-75" />

            {/* Phone frame */}
            <div className="relative w-72 md:w-80">
              <div className="bg-[#1A1A1A] rounded-[3rem] p-2 shadow-2xl ring-4 ring-black/10">
                <div className="bg-[#E5DDD5] rounded-[2.5rem] overflow-hidden">
                  {/* Status bar */}
                  <div className="bg-[#075E54] px-5 pt-4 pb-3">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-9 h-9 bg-white/20 rounded-full flex items-center justify-center shrink-0">
                        <Users size={16} className="text-white" />
                      </div>
                      <div className="flex-1">
                        <div className="text-white font-semibold text-sm">Chioma Weds Emeka</div>
                        <div className="text-white/70 text-xs">48 members</div>
                      </div>
                    </div>
                  </div>

                  {/* Chat messages */}
                  <div className="p-3 space-y-3 bg-[#E5DDD5] min-h-[320px]">
                    {/* Host message */}
                    <div className="flex justify-end">
                      <div className="bg-[#DCF8C6] rounded-2xl rounded-tr-sm px-3 py-2 max-w-[85%] shadow-sm">
                        <p className="text-[#1A1A1A] text-xs font-medium mb-1">Chioma (Bride)</p>
                        <p className="text-[#1A1A1A] text-xs leading-relaxed">
                          Hi everyone! Please use this link to pay for your Aso-Ebi and select your size.
                        </p>
                        <div className="mt-2 bg-white rounded-xl p-2.5 border border-gray-200">
                          <div className="flex items-center gap-2 mb-1">
                            <div className="w-6 h-6 bg-brand-green rounded-lg flex items-center justify-center shrink-0">
                              <span className="text-white text-[10px] font-bold">A</span>
                            </div>
                            <span className="text-[10px] font-bold text-brand-green">AsoLink</span>
                          </div>
                          <p className="text-[10px] font-semibold text-[#1A1A1A]">Chioma & Emeka Wedding</p>
                          <p className="text-[10px] text-gray-500">₦15,000 per unit · 6 sizes available</p>
                          <div className="mt-1.5 bg-brand-green text-white text-[10px] font-semibold text-center py-1.5 rounded-lg">
                            Pay Now
                          </div>
                        </div>
                        <p className="text-[10px] text-gray-500 text-right mt-1">10:32 AM</p>
                      </div>
                    </div>

                    {/* Replies */}
                    {[
                      { name: "Adaeze", msg: "Just paid! Size L" },
                      { name: "Funmi", msg: "Done! XL for me please" },
                      { name: "Kemi", msg: "Paid! Size M, deliver to Ikeja" },
                    ].map((r) => (
                      <div key={r.name} className="flex justify-start">
                        <div className="bg-white rounded-2xl rounded-tl-sm px-3 py-2 max-w-[80%] shadow-sm">
                          <p className="text-[10px] font-semibold text-[#075E54]">{r.name}</p>
                          <p className="text-xs text-[#1A1A1A]">{r.msg}</p>
                          <div className="flex items-center gap-1 mt-0.5 justify-end">
                            <CheckCircle size={10} className="text-[#075E54]" />
                            <CheckCircle size={10} className="text-[#075E54]" />
                          </div>
                        </div>
                      </div>
                    ))}

                    {/* Notification */}
                    <div className="flex justify-center">
                      <div className="bg-[#FEF3C7] border border-amber-200 rounded-xl px-3 py-1.5 flex items-center gap-1.5">
                        <Banknote size={12} className="text-amber-600 shrink-0" />
                        <span className="text-[10px] text-amber-800 font-medium">8 of 20 paid — ₦120,000 collected</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Content */}
          <div className="order-1 lg:order-2">
            <div className="inline-flex items-center gap-2 bg-[#25D366]/10 text-[#128C7E] font-semibold text-sm px-4 py-2 rounded-full mb-6 border border-[#25D366]/20">
              <WhatsAppIcon size={16} className="text-[#25D366]" />
              Works where Nigerians already live
            </div>
            <h2 className="font-display text-3xl md:text-4xl font-bold text-text mb-5">
              Your Guests Already Have WhatsApp.{" "}
              <span className="text-[#25D366]">That&apos;s All They Need.</span>
            </h2>
            <p className="text-text-muted text-lg leading-relaxed mb-8">
              No app to download. No account to create. Drop your AsoLink link in the group chat and watch payments roll in — from Lagos to London to the village.
            </p>
            <ul className="space-y-4">
              {features.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-brand-green/10 rounded-xl flex items-center justify-center shrink-0 mt-0.5">
                    <Icon size={16} className="text-brand-green" />
                  </div>
                  <span className="text-text-muted text-sm leading-relaxed">{text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

// ── PRICING ───────────────────────────────────────────────
function Pricing() {
  const plans = [
    {
      name: "Free",
      price: "₦0",
      period: "forever",
      desc: "Perfect for small weddings and first-timers",
      highlight: false,
      badge: null,
      features: [
        "1 active event at a time",
        "Card, bank transfer & USSD",
        "Real-time payment dashboard",
        "WhatsApp order tracking",
        "Email or SMS receipt to guests",
        "Manual payout (within 24h)",
      ],
      missing: ["Custom brand colours", "Unlimited events", "Instant payouts", "Export to Excel", "Priority support"],
      cta: "Start for free",
      ctaHref: "/signup",
    },
    {
      name: "Premium",
      price: "₦3,000",
      period: "/month",
      desc: "Everything you need for your perfect day",
      highlight: true,
      badge: "Most popular",
      features: [
        "Unlimited active events",
        "All payment methods",
        "Advanced dashboard & analytics",
        "Custom brand colours for your page",
        "Instant payouts (within 2 hours)",
        "Export full guest list to Excel",
        "Automated WhatsApp reminders",
        "Priority support",
      ],
      missing: [],
      cta: "Go Premium",
      ctaHref: "/signup",
    },
    {
      name: "Pro",
      price: "₦8,000",
      period: "/month",
      desc: "For planners managing multiple events",
      highlight: false,
      badge: null,
      features: [
        "Everything in Premium",
        "2% platform fee (lowest)",
        "Dedicated account manager",
        "White-label event pages",
        "Bulk vendor partnerships",
        "API access for integrations",
      ],
      missing: [],
      cta: "Go Pro",
      ctaHref: "/signup",
    },
  ];

  return (
    <section id="pricing" className="py-20 md:py-28 bg-surface">
      <div className="max-w-6xl mx-auto px-4">
        <div className="text-center mb-14">
          <div className="text-sm font-bold text-brand-green uppercase tracking-widest mb-3">Pricing</div>
          <h2 className="font-display text-3xl md:text-4xl lg:text-5xl font-bold text-text mb-4">
            Simple, <span className="text-brand-green">Transparent</span> Pricing
          </h2>
          <p className="text-text-muted text-lg max-w-2xl mx-auto">
            No hidden fees. No percentage cuts. Start free and upgrade when you need more.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6 max-w-5xl mx-auto">
          {plans.map((plan) => (
            <div key={plan.name}
              className={`relative rounded-2xl p-8 flex flex-col ${
                plan.highlight
                  ? "bg-brand-green text-white shadow-green scale-[1.03]"
                  : "bg-white border border-border shadow-sm"
              }`}>
              {plan.badge && (
                <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-brand-gold text-white text-xs font-bold px-3 py-1 rounded-full">
                  {plan.badge}
                </span>
              )}

              <div className="mb-6">
                <div className={`text-sm font-medium mb-2 ${plan.highlight ? "text-white/70" : "text-text-muted"}`}>{plan.name}</div>
                <div className="flex items-end gap-1 mb-2">
                  <span className="font-display text-4xl font-bold">{plan.price}</span>
                  <span className={`text-sm mb-1.5 ${plan.highlight ? "text-white/70" : "text-text-muted"}`}>{plan.period}</span>
                </div>
                <p className={`text-sm ${plan.highlight ? "text-white/75" : "text-text-muted"}`}>{plan.desc}</p>
              </div>

              <ul className="space-y-3 flex-1 mb-7">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check size={16} className={`mt-0.5 shrink-0 ${plan.highlight ? "text-white/90" : "text-brand-green"}`} />
                    <span className={`text-sm ${plan.highlight ? "text-white/90" : "text-text-muted"}`}>{f}</span>
                  </li>
                ))}
                {plan.missing.map((f) => (
                  <li key={f} className="flex items-start gap-2 opacity-40">
                    <X size={16} className="mt-0.5 shrink-0 text-current" />
                    <span className="text-sm line-through">{f}</span>
                  </li>
                ))}
              </ul>

              <Link href={plan.ctaHref}
                className={`text-center font-semibold py-3.5 px-6 rounded-xl transition-all active:scale-95 flex items-center justify-center gap-2 ${
                  plan.highlight
                    ? "bg-white text-brand-green hover:bg-white/95"
                    : "bg-brand-green text-white hover:bg-brand-green-light"
                }`}>
                <ArrowRight size={16} /> {plan.cta}
              </Link>
            </div>
          ))}
        </div>

        <p className="text-center text-text-muted mt-8 text-sm flex items-center justify-center gap-2">
          <MessageCircle size={16} className="text-[#25D366]" />
          Questions? Chat with us on{" "}
          <a href="https://wa.me/2348064046370" target="_blank" rel="noopener noreferrer" className="text-[#25D366] hover:underline font-semibold">WhatsApp</a>
        </p>
      </div>
    </section>
  );
}

// ── TESTIMONIALS ──────────────────────────────────────────
function Testimonials() {
  const reviews = [
    {
      name: "Chidinma Okonkwo",
      role: "Bride, Lagos 2024",
      quote: "I collected over ₦1.5 million in just 3 days! No more chasing people or checking my account every hour. AsoLink saved my sanity before my wedding.",
      rating: 5,
    },
    {
      name: "Amaka Eze",
      role: "Wedding Planner, Abuja",
      quote: "I recommend AsoLink to all my brides now. It is professional, easy, and the tracking feature means I can help manage the Aso-Ebi list efficiently across multiple events.",
      rating: 5,
    },
    {
      name: "Folake Adeyemi",
      role: "Bride, Port Harcourt 2024",
      quote: "My aunties in the village were able to pay without any wahala. The USSD option was a lifesaver. Everyone said it was the smoothest Aso-Ebi collection they had ever seen.",
      rating: 5,
    },
  ];

  return (
    <section id="testimonials" className="py-20 md:py-28 bg-surface-2">
      <div className="max-w-6xl mx-auto px-4">
        <div className="text-center mb-14">
          <div className="text-sm font-bold text-brand-green uppercase tracking-widest mb-3">Testimonials</div>
          <h2 className="font-display text-3xl md:text-4xl lg:text-5xl font-bold text-text mb-4">
            Loved by <span className="text-brand-green">Nigerian Brides</span>
          </h2>
          <p className="text-text-muted text-lg max-w-2xl mx-auto">
            Join thousands of brides who have made their Aso-Ebi collection completely stress-free
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {reviews.map((r) => (
            <div key={r.name} className="bg-white rounded-2xl p-8 border border-border hover:shadow-card-hover transition-all flex flex-col">
              <Quote size={36} className="text-brand-gold/40 mb-4 shrink-0" />

              <div className="flex items-center gap-1 mb-4">
                {[...Array(r.rating)].map((_, i) => (
                  <Star key={i} size={16} className="fill-brand-gold text-brand-gold" />
                ))}
              </div>

              <p className="text-text leading-relaxed flex-1 mb-6 italic">
                &ldquo;{r.quote}&rdquo;
              </p>

              <div className="flex items-center gap-3 pt-5 border-t border-border">
                <div className="w-12 h-12 bg-brand-green/10 rounded-full flex items-center justify-center shrink-0">
                  <Users size={20} className="text-brand-green" />
                </div>
                <div>
                  <p className="font-semibold text-text">{r.name}</p>
                  <p className="text-sm text-text-muted">{r.role}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── CTA ───────────────────────────────────────────────────
function CTA() {
  return (
    <section className="py-20 md:py-28">
      <div className="max-w-6xl mx-auto px-4">
        <div className="bg-brand-green rounded-3xl p-12 md:p-16 adire-pattern text-center relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(0,0,0,0)_0%,_rgba(0,0,0,0.15)_100%)]" />
          <div className="relative">
            <h2 className="font-display text-3xl md:text-5xl font-bold text-white mb-5">
              Ready to Collect Your Aso-Ebi Without the Stress?
            </h2>
            <p className="text-white/80 text-lg mb-10 max-w-xl mx-auto">
              Join 5,000+ Nigerian brides who have already made their wedding planning easier. Your guests are already on WhatsApp — your link is one tap away.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link href="/signup"
                className="inline-flex items-center justify-center gap-2 bg-white text-brand-green font-bold py-4 px-8 rounded-xl hover:bg-white/95 transition-all active:scale-95 text-base">
                <ArrowRight size={20} /> Create your free link
              </Link>
              <a href="https://wa.me/2348064046370" target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 border-2 border-white text-white font-bold py-4 px-8 rounded-xl hover:bg-white/10 transition-all text-base">
                <WhatsAppIcon size={20} /> Chat on WhatsApp
              </a>
            </div>
            <p className="text-white/55 text-xs mt-5">Free forever for basic use. No credit card required.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

// ── FOOTER ────────────────────────────────────────────────
function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="bg-[#0F1A14] text-white">
      <div className="max-w-6xl mx-auto px-4 py-14">
        <div className="grid md:grid-cols-4 gap-10 mb-12">
          {/* Brand col */}
          <div className="md:col-span-2">
            <Logo href="/" size="md" invert className="mb-4" />
            <p className="text-white/60 max-w-sm mb-5 text-sm leading-relaxed">
              The easiest way for Nigerian brides and event hosts to collect Aso-Ebi payments via WhatsApp. No stress, no chasing, no spreadsheets.
            </p>
            <p className="text-white/40 text-sm flex items-center gap-2">
              <Heart size={14} className="text-brand-green fill-brand-green" />
              Made in Lagos, Nigeria
            </p>
          </div>

          {/* Product */}
          <div>
            <h4 className="font-semibold text-white text-sm mb-5">Product</h4>
            <ul className="space-y-3 text-sm">
              {[
                { href: "#how-it-works", label: "How it Works" },
                { href: "#pricing", label: "Pricing" },
                { href: "#testimonials", label: "Testimonials" },
                { href: "/find-order", label: "Find My Order" },
                { href: "/signup", label: "Get Started Free" },
              ].map(({ href, label }) => (
                <li key={href}>
                  <Link href={href} className="text-white/60 hover:text-white transition-colors">{label}</Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Legal & Contact */}
          <div>
            <h4 className="font-semibold text-white text-sm mb-5">Company</h4>
            <ul className="space-y-3 text-sm">
              {[
                { href: "/privacy", label: "Privacy Policy" },
                { href: "/terms", label: "Terms of Service" },
                { href: "mailto:hello@asolink.ng", label: "hello@asolink.ng" },
              ].map(({ href, label }) => (
                <li key={href}>
                  <a href={href} className="text-white/60 hover:text-white transition-colors">{label}</a>
                </li>
              ))}
            </ul>

            {/* Social icons */}
            <div className="flex items-center gap-4 mt-6">
              <a href="https://instagram.com/asolink.ng" aria-label="Instagram" className="text-white/50 hover:text-white transition-colors">
                {/* Instagram icon */}
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/>
                  <circle cx="12" cy="12" r="4"/>
                  <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/>
                </svg>
              </a>
              <a href="https://twitter.com/asolink_ng" aria-label="X / Twitter" className="text-white/50 hover:text-white transition-colors">
                {/* X (Twitter) icon */}
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.746l7.73-8.835L1.254 2.25H8.08l4.253 5.622 5.911-5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                </svg>
              </a>
              <a href="https://wa.me/2348064046370" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" className="text-white/50 hover:text-[#25D366] transition-colors">
                <WhatsAppIcon size={20} />
              </a>
              <a href="mailto:hello@asolink.ng" aria-label="Email" className="text-white/50 hover:text-white transition-colors">
                <Mail size={20} />
              </a>
            </div>
          </div>
        </div>

        <div className="border-t border-white/10 pt-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-white/40 text-sm">{year} AsoLink. All rights reserved.</p>
          <p className="text-white/30 text-xs flex items-center gap-2">
            <ShieldCheck size={14} className="text-brand-green" />
            Secured by Paystack
          </p>
        </div>
      </div>
    </footer>
  );
}

// ── PAGE ASSEMBLY ─────────────────────────────────────────
// Bell icon used in WhatsApp section features


export default function LandingPage() {
  return (
    <div className="min-h-screen bg-surface">
      <Navbar />
      <Hero />
      <Stats />
      <HowItWorks />
      <WhatsAppSection />
      <Pricing />
      <Testimonials />
      <CTA />
      <Footer />
    </div>
  );
}