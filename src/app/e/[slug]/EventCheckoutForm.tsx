"use client";

import { useState, useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import toast from "react-hot-toast";
import { ArrowRight, Truck, MapPin, User, Phone, Mail, MessageSquare } from "lucide-react";
import { orderSchema, SIZE_FREEFORM, type OrderFormData } from "@/utils/validators";
import { formatNaira } from "@/utils/formatters";

interface Props {
  eventId: string;
  sizeOptions: string[];
  deliveryEnabled: boolean;
  priceKobo: number;
  deliveryFeeKobo: number;
  accentColor?: string;
  flexible: boolean;
}

export default function EventCheckoutForm({
  eventId,
  sizeOptions,
  deliveryEnabled,
  priceKobo,
  deliveryFeeKobo,
  accentColor = "#0D6E4B",
  flexible,
}: Props) {
  const [isLoading, setIsLoading] = useState(false);
  const [sameWhatsApp, setSameWhatsApp] = useState(true);
  const submitting = useRef(false);

  useEffect(() => {
    // Re-enable the button if the guest comes back with the Back button
    const reset = () => { submitting.current = false; setIsLoading(false); };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  const {
    register,
    handleSubmit,
    watch,
    setValue,       // ← needed to sync the hidden whatsapp field
    setError,
    formState: { errors },
  } = useForm<OrderFormData>({
    resolver: zodResolver(orderSchema),
    defaultValues: { delivery_type: "pickup", guest_whatsapp: "" },
  });

  const deliveryType = watch("delivery_type");
  const selectedSize = watch("size");
  const guestPhone = watch("guest_phone");

  /**
   * BUG FIX — WhatsApp same-as-phone toggle.
   *
   * Problem: when sameWhatsApp=true the <input> for guest_whatsapp is not
   * rendered, so react-hook-form keeps the field at its defaultValue of "".
   * Zod's nigerianPhone validator rejects "" and handleSubmit never calls
   * onSubmit — the form appears frozen with no error shown.
   *
   * Fix: keep guest_whatsapp in sync with guest_phone via setValue whenever
   * the toggle is ON, so Zod always sees a real phone number to validate.
   * When the toggle is turned OFF, clear the field so the user must type
   * their own number and Zod validates that instead.
   */
  useEffect(() => {
    if (sameWhatsApp) {
      // Mirror whatever is currently in guest_phone into guest_whatsapp.
      // shouldValidate:false stops an eager red error flashing while the
      // user is still typing their phone number.
      setValue("guest_whatsapp", guestPhone ?? "", { shouldValidate: false });
    }
  }, [sameWhatsApp, guestPhone, setValue]);

  // When the user turns the toggle OFF, wipe the mirrored value so they
  // get a blank input and must fill in their own WhatsApp number.
  const handleToggle = () => {
    setSameWhatsApp((prev) => {
      if (prev) {
        // Switching from ON → OFF: clear the synced value
        setValue("guest_whatsapp", "", { shouldValidate: false });
      }
      return !prev;
    });
  };

  const amountNaira = watch("amount_naira");
  const totalKobo = flexible
    ? Math.round((amountNaira || 0) * 100)
    : priceKobo + (deliveryType === "delivery" ? deliveryFeeKobo : 0);

  const onSubmit = async (data: OrderFormData) => {
    if (data.size === SIZE_FREEFORM && !data.size_yards) {
      setError("size_yards", { message: "Enter the number of yards" });
      return;
    }
    if (flexible && Math.round((data.amount_naira ?? 0) * 100) < priceKobo) {
      setError("amount_naira", { message: `Enter at least ${formatNaira(priceKobo)}` });
      return;
    }
    if (submitting.current) return;
    submitting.current = true;
    setIsLoading(true);
    let redirecting = false;
    try {
      const payload = {
        ...data,
        // Defensive: re-apply the same-as-phone logic at submit time even
        // though the useEffect already synced the field — belt-and-braces.
        guest_whatsapp: sameWhatsApp ? data.guest_phone : data.guest_whatsapp,
        event_id: eventId,
      };

      const res = await fetch("/api/initiate-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const result = await res.json();

      if (!res.ok) {
        // BUG FIX — result.error might be an object (e.g. {code, id, message})
        // if the API throws a Supabase/Paystack error object.  Passing an
        // object directly to toast.error causes React error #31 ("Objects are
        // not valid as React children").  Always coerce to a string first.
        const errorMessage =
          typeof result.error === "string"
            ? result.error
            : result.error?.message ?? result.message ?? "Failed to initiate payment";
        toast.error(errorMessage);
        return;
      }

      // Redirect to Paystack hosted checkout
      redirecting = true;
      window.location.href = result.authorization_url;
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      if (!redirecting) {
        submitting.current = false;
        setIsLoading(false);
      }
    }
  };

  return (
    <div className="card p-6 space-y-6">
      <h2 className="font-display text-xl font-bold text-text">Your order</h2>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {/* ── Personal info ─────────────────────── */}
        <div className="space-y-4">
          {/* Full name */}
          <div>
            <label className="block text-sm font-medium text-text mb-1.5">
              <User size={13} className="inline mr-1" /> Full name *
            </label>
            <input
              {...register("guest_name")}
              type="text"
              placeholder="Your full name"
              autoComplete="name"
              className="input-base"
            />
            {errors.guest_name && (
              <p className="text-red-500 text-xs mt-1">{errors.guest_name.message}</p>
            )}
          </div>

          {/* Phone number */}
          <div>
            <label className="block text-sm font-medium text-text mb-1.5">
              <Phone size={13} className="inline mr-1" /> Phone number *
            </label>
            <input
              {...register("guest_phone")}
              type="tel"
              placeholder="08012345678"
              autoComplete="tel"
              className="input-base"
            />
            {errors.guest_phone && (
              <p className="text-red-500 text-xs mt-1">{errors.guest_phone.message}</p>
            )}
          </div>

          {/* WhatsApp — toggle same as phone */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-sm font-medium text-text">
                <MessageSquare size={13} className="inline mr-1" /> WhatsApp number *
              </label>
              <button
                type="button"
                onClick={handleToggle}   // ← uses the new handler above
                className="flex items-center gap-1.5 text-xs text-brand-green font-medium"
              >
                <span
                  className={`w-8 h-4 rounded-full transition-colors relative ${
                    sameWhatsApp ? "bg-brand-green" : "bg-border"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-3 h-3 bg-white rounded-full shadow transition-all ${
                      sameWhatsApp ? "left-4" : "left-0.5"
                    }`}
                  />
                </span>
                Same as phone
              </button>
            </div>

            {sameWhatsApp ? (
              <div className="input-base bg-surface-2 text-text-muted text-sm flex items-center gap-2">
                <MessageSquare size={13} className="shrink-0" />
                <span>{guestPhone || "Same as your phone number"}</span>
              </div>
            ) : (
              <input
                {...register("guest_whatsapp")}
                type="tel"
                placeholder="08012345678"
                autoComplete="tel"
                className="input-base"
              />
            )}
            {!sameWhatsApp && errors.guest_whatsapp && (
              <p className="text-red-500 text-xs mt-1">{errors.guest_whatsapp.message}</p>
            )}
          </div>

          {/* Email — optional but needed for email receipts */}
          <div>
            <label className="block text-sm font-medium text-text mb-1.5">
              <Mail size={13} className="inline mr-1" /> Email address
              <span className="text-text-muted font-normal ml-1">* (one order per email)</span>
            </label>
            <input
              {...register("guest_email")}
              type="email"
              placeholder="your@email.com"
              autoComplete="email"
              className="input-base"
            />
            {errors.guest_email && (
              <p className="text-red-500 text-xs mt-1">{errors.guest_email.message}</p>
            )}
          </div>
        </div>

        {/* ── Size selector ───────────────────── */}
        <div>
          <label className="block text-sm font-medium text-text mb-2">Select size *</label>
          <div className="flex flex-wrap gap-2">
            {sizeOptions.map((size) => (
              <label key={size} className="cursor-pointer">
                <input
                  {...register("size")}
                  type="radio"
                  value={size}
                  className="sr-only"
                />
                <span
                  style={
                    selectedSize === size
                      ? { backgroundColor: accentColor, borderColor: accentColor }
                      : {}
                  }
                  className={`inline-flex px-4 py-2.5 rounded-xl text-sm font-medium border transition-all cursor-pointer ${
                    selectedSize === size
                      ? "text-white border-transparent"
                      : "bg-white text-text-muted border-border hover:border-brand-green/50"
                  }`}
                >
                  {size}
                </span>
              </label>
            ))}
          </div>
          {errors.size && (
            <p className="text-red-500 text-xs mt-1">{errors.size.message}</p>
          )}
        </div>

        {selectedSize === SIZE_FREEFORM && (
          <div>
            <label className="block text-sm font-medium text-text mb-1.5">Number of yards *</label>
            <input
              {...register("size_yards", {
                shouldUnregister: true,
                setValueAs: (v) => (v === "" || v === undefined ? undefined : Number(v)),
              })}
              type="number"
              inputMode="decimal"
              step="0.5"
              placeholder="e.g. 6"
              className="input-base"
            />
            {errors.size_yards && <p className="text-red-500 text-xs mt-1">{errors.size_yards.message}</p>}
          </div>
        )}

        {flexible && (
          <div>
            <label className="block text-sm font-medium text-text mb-1.5">Amount to send (₦) *</label>
            <input
              {...register("amount_naira", {
                setValueAs: (v) => (v === "" || v === undefined ? undefined : Number(v)),
              })}
              type="number"
              inputMode="decimal"
              placeholder={`Minimum ${formatNaira(priceKobo)}`}
              className="input-base"
            />
            {errors.amount_naira && <p className="text-red-500 text-xs mt-1">{errors.amount_naira.message}</p>}
          </div>
        )}

        {/* ── Delivery ─────────────────────────── */}
        {!flexible && <div>
          <label className="block text-sm font-medium text-text mb-2">Collection method *</label>
          <div className="grid grid-cols-2 gap-3">
            <label className="cursor-pointer">
              <input
                {...register("delivery_type")}
                type="radio"
                value="pickup"
                className="sr-only"
              />
              <div
                className={`p-4 rounded-xl border-2 transition-all ${
                  deliveryType === "pickup"
                    ? "border-brand-green bg-brand-green/5"
                    : "border-border hover:border-brand-green/30"
                }`}
              >
                <MapPin
                  size={18}
                  className={
                    deliveryType === "pickup" ? "text-brand-green" : "text-text-muted"
                  }
                />
                <div className="font-medium text-sm text-text mt-2">Pickup</div>
                <div className="text-xs text-text-muted">Collect at host location</div>
              </div>
            </label>

            {deliveryEnabled ? (
              <label className="cursor-pointer">
                <input
                  {...register("delivery_type")}
                  type="radio"
                  value="delivery"
                  className="sr-only"
                />
                <div
                  className={`p-4 rounded-xl border-2 transition-all ${
                    deliveryType === "delivery"
                      ? "border-brand-green bg-brand-green/5"
                      : "border-border hover:border-brand-green/30"
                  }`}
                >
                  <Truck
                    size={18}
                    className={
                      deliveryType === "delivery" ? "text-brand-green" : "text-text-muted"
                    }
                  />
                  <div className="font-medium text-sm text-text mt-2">Delivery</div>
                  <div className="text-xs text-text-muted">
                    {deliveryFeeKobo === 0 ? "Free" : `+${formatNaira(deliveryFeeKobo)}`}
                  </div>
                </div>
              </label>
            ) : (
              <div className="p-4 rounded-xl border-2 border-dashed border-border opacity-40">
                <Truck size={18} className="text-text-muted" />
                <div className="font-medium text-sm text-text-muted mt-2">Delivery</div>
                <div className="text-xs text-text-muted">Not available</div>
              </div>
            )}
          </div>
        </div>}

        {/* Delivery address */}
        {deliveryType === "delivery" && (
          <div>
            <label className="block text-sm font-medium text-text mb-1.5">
              Delivery address *
            </label>
            <textarea
              {...register("delivery_address")}
              rows={3}
              placeholder="Street address, area, city"
              className="input-base resize-none"
            />
            {errors.delivery_address && (
              <p className="text-red-500 text-xs mt-1">{errors.delivery_address.message}</p>
            )}
          </div>
        )}

        {/* ── Order summary ────────────────────── */}
        <div className="bg-surface-2 rounded-xl p-4 space-y-2 text-sm">
          <div className="flex justify-between text-text-muted">
            <span>{flexible ? "Your amount" : "Fabric price"}</span>
            <span>{formatNaira(flexible ? totalKobo : priceKobo)}</span>
          </div>
          {deliveryType === "delivery" && (
            <div className="flex justify-between text-text-muted">
              <span>Delivery fee</span>
              <span>
                {deliveryFeeKobo === 0 ? "Free" : formatNaira(deliveryFeeKobo)}
              </span>
            </div>
          )}
          <div className="flex justify-between font-bold text-base border-t border-border pt-2">
            <span className="text-text">Total</span>
            <span style={{ color: accentColor }}>{formatNaira(totalKobo)}</span>
          </div>
        </div>

        {/* ── Submit ──────────────────────────── */}
        <button
          type="submit"
          disabled={isLoading}
          className="w-full flex items-center justify-center gap-2 text-base py-4 rounded-xl text-white font-semibold hover:opacity-90 active:scale-95 transition-all disabled:opacity-50"
          style={{ backgroundColor: accentColor }}
        >
          {isLoading ? (
            <>
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              Preparing checkout...
            </>
          ) : (
            <>
              Pay {formatNaira(totalKobo)} securely <ArrowRight size={18} />
            </>
          )}
        </button>

        <p className="text-xs text-text-muted text-center">
          You will be redirected to Paystack to complete payment securely.
        </p>
      </form>
    </div>
  );
}