"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import toast from "react-hot-toast";
import { ArrowRight, Truck, MapPin, User, Phone } from "lucide-react";
import { orderSchema, type OrderFormData } from "@/utils/validators";
import { formatNaira } from "@/utils/formatters";

interface Props {
  eventId: string;
  sizeOptions: string[];
  deliveryEnabled: boolean;
  priceKobo: number;
  deliveryFeeKobo: number;
  accentColor?: string;
}

export default function EventCheckoutForm({
  eventId,
  sizeOptions,
  deliveryEnabled,
  priceKobo,
  deliveryFeeKobo,
  accentColor = "#0D6E4B",
}: Props) {
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<OrderFormData>({
    resolver: zodResolver(orderSchema),
    defaultValues: { delivery_type: "pickup" },
  });

  const deliveryType = watch("delivery_type");
  const selectedSize = watch("size");

  const totalKobo =
    priceKobo + (deliveryType === "delivery" ? deliveryFeeKobo : 0);

  const onSubmit = async (data: OrderFormData) => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/initiate-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_id: eventId, ...data }),
      });

      const result = await res.json();

      if (!res.ok) {
        toast.error(result.error || "Failed to initiate payment");
        return;
      }

      // Redirect to Paystack checkout page
      window.location.href = result.authorization_url;
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="card p-6 space-y-6">
      <h2 className="font-display text-xl font-bold text-text">Your order</h2>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {/* ── Personal info ───────────────────── */}
        <div className="space-y-4">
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

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-text mb-1.5">
                <Phone size={13} className="inline mr-1" /> Phone *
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
            <div>
              <label className="block text-sm font-medium text-text mb-1.5">WhatsApp *</label>
              <input
                {...register("guest_whatsapp")}
                type="tel"
                placeholder="08012345678"
                className="input-base"
              />
              {errors.guest_whatsapp && (
                <p className="text-red-500 text-xs mt-1">{errors.guest_whatsapp.message}</p>
              )}
            </div>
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
                  className={`inline-flex px-4 py-2.5 rounded-xl text-sm font-medium border transition-all ${
                    selectedSize === size
                      ? "bg-brand-green text-white border-brand-green"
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

        {/* ── Delivery option ─────────────────── */}
        <div>
          <label className="block text-sm font-medium text-text mb-2">Collection method *</label>
          <div className="grid grid-cols-2 gap-3">
            <label className="cursor-pointer">
              <input
                {...register("delivery_type")}
                type="radio"
                value="pickup"
                className="sr-only"
              />
              <div className={`p-4 rounded-xl border-2 transition-all ${
                deliveryType === "pickup"
                  ? "border-brand-green bg-brand-green/5"
                  : "border-border hover:border-brand-green/30"
              }`}>
                <MapPin size={18} className={deliveryType === "pickup" ? "text-brand-green" : "text-text-muted"} />
                <div className="font-medium text-sm text-text mt-2">Pickup</div>
                <div className="text-xs text-text-muted">Collect at host&apos;s address</div>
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
                <div className={`p-4 rounded-xl border-2 transition-all ${
                  deliveryType === "delivery"
                    ? "border-brand-green bg-brand-green/5"
                    : "border-border hover:border-brand-green/30"
                }`}>
                  <Truck size={18} className={deliveryType === "delivery" ? "text-brand-green" : "text-text-muted"} />
                  <div className="font-medium text-sm text-text mt-2">Delivery</div>
                  <div className="text-xs text-text-muted">
                    {deliveryFeeKobo === 0 ? "Free" : `+${formatNaira(deliveryFeeKobo)}`}
                  </div>
                </div>
              </label>
            ) : (
              <div className="p-4 rounded-xl border-2 border-dashed border-border opacity-50">
                <Truck size={18} className="text-text-muted" />
                <div className="font-medium text-sm text-text-muted mt-2">Delivery</div>
                <div className="text-xs text-text-muted">Not available</div>
              </div>
            )}
          </div>
        </div>

        {/* ── Delivery address ────────────────── */}
        {deliveryType === "delivery" && (
          <div>
            <label className="block text-sm font-medium text-text mb-1.5">Delivery address *</label>
            <textarea
              {...register("delivery_address")}
              rows={3}
              placeholder="Enter your full delivery address including street, area, and city"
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
            <span>Fabric price</span>
            <span>{formatNaira(priceKobo)}</span>
          </div>
          {deliveryType === "delivery" && (
            <div className="flex justify-between text-text-muted">
              <span>Delivery fee</span>
              <span>{deliveryFeeKobo === 0 ? "Free" : formatNaira(deliveryFeeKobo)}</span>
            </div>
          )}
          <div className="flex justify-between font-bold text-text text-base border-t border-border pt-2">
            <span>Total</span>
            <span className="text-brand-green">{formatNaira(totalKobo)}</span>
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
          You&apos;ll be redirected to Paystack to complete payment. Your details are secure.
        </p>
      </form>
    </div>
  );
}
