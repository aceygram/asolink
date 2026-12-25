"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import toast from "react-hot-toast";
import { ArrowLeft, Save, X, AlertTriangle } from "lucide-react";
import {
  createEventSchema, SIZE_WOMEN, SIZE_MEN, SIZE_FREEFORM, type CreateEventFormData,
} from "@/utils/validators";
import { formatNaira, nairaToKobo, koboToNaira } from "@/utils/formatters";
import { createClient } from "@/lib/supabase";

const DEFAULT_SIZES = [SIZE_WOMEN, SIZE_MEN, SIZE_FREEFORM];

const PRICING_OPTIONS = [
  { value: "fixed", title: "Fixed price", text: "Everyone pays the same" },
  { value: "flexible", title: "Freeform", text: "Guests choose the amount" },
];

function SizeSelector({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (size: string) =>
    onChange(value.includes(size) ? value.filter((s) => s !== size) : [...value, size]);
  return (
    <div className="flex flex-wrap gap-2">
      {DEFAULT_SIZES.map((size) => (
        <button key={size} type="button" aria-pressed={value.includes(size)} onClick={() => toggle(size)}
          className={`px-4 py-2.5 rounded-xl text-sm font-medium border transition-all ${
            value.includes(size) ? "bg-brand-green text-white border-brand-green" : "bg-white text-text-muted border-border hover:border-brand-green/50"
          }`}>{size}</button>
      ))}
    </div>
  );
}

export default function EditEventPage() {
  const params = useParams();
  const id = params.id as string;
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [eventStatus, setEventStatus] = useState<string>("active");

  const { register, handleSubmit, control, watch, reset, formState: { errors } } = useForm<CreateEventFormData>({
    resolver: zodResolver(createEventSchema),
    defaultValues: { price_type: "fixed", size_options: [], delivery_enabled: false, total_slots: null },
  });

  const deliveryEnabled = watch("delivery_enabled");
  const priceNaira = watch("price_naira");
  const flexible = watch("price_type") === "flexible";

  // Load existing event data
  useEffect(() => {
    const supabase = createClient();
    supabase.from("events").select("*").eq("id", id).single()
      .then(({ data, error }) => {
        if (error || !data) { toast.error("Event not found"); router.push("/dashboard"); return; }
        setEventStatus(data.status);
        // Local time, so saving does not shift the deadline by the UTC offset
        const d = new Date(data.deadline);
        const deadlineLocal = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        reset({
          title: data.title,
          description: data.description ?? "",
          price_type: data.price_type ?? "fixed",
          price_naira: koboToNaira(data.price_per_unit),
          deadline: deadlineLocal,
          pickup_address: data.pickup_address,
          // Old sizes are dropped; the host picks from the new three
          size_options: (data.size_options ?? []).filter((s: string) => DEFAULT_SIZES.includes(s)),
          delivery_enabled: data.delivery_fee !== null,
          delivery_fee_naira: data.delivery_fee ? koboToNaira(data.delivery_fee) : 0,
          total_slots: data.total_slots ?? null,
        });
        setLoading(false);
      });
  }, [id, reset, router]);

  const onSubmit = async (data: CreateEventFormData) => {
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/update-event", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_id: id, action: "update", ...data, deadline: new Date(data.deadline).toISOString() }),
      });
      const result = await res.json();
      if (!res.ok) { toast.error(result.error || "Update failed"); return; }
      toast.success("Event updated!");
      router.push(`/dashboard/events/${id}`);
    } catch { toast.error("Something went wrong"); }
    finally { setIsSubmitting(false); }
  };

  const handleClose = async () => {
    if (!confirm("Close this event? Guests will no longer be able to pay. You can reopen it later.")) return;
    setIsClosing(true);
    try {
      const res = await fetch("/api/update-event", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_id: id, action: "close" }),
      });
      const result = await res.json();
      if (!res.ok) { toast.error(result.error || "Failed to close event"); return; }
      toast.success("Event closed.");
      router.push(`/dashboard/events/${id}`);
    } catch { toast.error("Something went wrong"); }
    finally { setIsClosing(false); }
  };

  const handleReopen = async () => {
    setIsClosing(true);
    try {
      const res = await fetch("/api/update-event", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_id: id, action: "reopen" }),
      });
      const result = await res.json();
      if (!res.ok) { toast.error(result.error || "Failed to reopen event"); return; }
      toast.success("Event reopened!");
      router.push(`/dashboard/events/${id}`);
    } catch { toast.error("Something went wrong"); }
    finally { setIsClosing(false); }
  };

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const minDeadline = tomorrow.toISOString().slice(0, 16);

  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <span className="w-8 h-8 border-2 border-brand-green/30 border-t-brand-green rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface">
      <nav className="sticky top-0 z-40 bg-white border-b border-border">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center gap-3">
          <Link href={`/dashboard/events/${id}`} className="text-text-muted hover:text-text">
            <ArrowLeft size={20} />
          </Link>
          <h1 className="font-semibold text-text flex-1">Edit Event</h1>
          {eventStatus === "active" ? (
            <button onClick={handleClose} disabled={isClosing}
              className="flex items-center gap-1.5 text-sm text-red-600 hover:text-red-700 border border-red-200 px-3 py-1.5 rounded-xl hover:bg-red-50 transition-all disabled:opacity-50">
              <X size={14} /> {isClosing ? "Closing..." : "Close event"}
            </button>
          ) : (
            <button onClick={handleReopen} disabled={isClosing}
              className="flex items-center gap-1.5 text-sm text-brand-green border border-brand-green/30 px-3 py-1.5 rounded-xl hover:bg-brand-green/5 transition-all disabled:opacity-50">
              {isClosing ? "Reopening..." : "Reopen event"}
            </button>
          )}
        </div>
      </nav>

      {eventStatus === "closed" && (
        <div className="max-w-3xl mx-auto px-4 pt-4">
          <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm">
            <AlertTriangle size={16} className="text-amber-500 mt-0.5 shrink-0" />
            <span className="text-amber-700">This event is closed. Guests cannot make new payments. Reopen it to accept orders again.</span>
          </div>
        </div>
      )}

      <div className="max-w-3xl mx-auto px-4 py-6">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
          {/* Basic info */}
          <div className="card p-6 space-y-5">
            <h2 className="font-semibold text-text">Event Details</h2>
            <div>
              <label className="block text-sm font-medium text-text mb-1.5">Event title *</label>
              <input {...register("title")} type="text" className="input-base" />
              {errors.title && <p className="text-red-500 text-xs mt-1">{errors.title.message}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-text mb-1.5">Description</label>
              <textarea {...register("description")} rows={3} className="input-base resize-none" />
            </div>

            {/* Pricing type */}
            <div>
              <span className="block text-sm font-medium text-text mb-2">Pricing</span>
              <div className="grid grid-cols-2 gap-3">
                {PRICING_OPTIONS.map((o) => (
                  <label key={o.value} className="cursor-pointer">
                    <input {...register("price_type")} type="radio" value={o.value} className="peer sr-only" />
                    <div className="h-full p-4 rounded-xl border-2 border-border transition-all hover:border-brand-green/30 peer-checked:border-brand-green peer-checked:bg-brand-green/5 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-green/40">
                      <div className="font-medium text-sm text-text">{o.title}</div>
                      <div className="text-xs text-text-muted mt-0.5">{o.text}</div>
                    </div>
                  </label>
                ))}
              </div>
              <p className="text-xs text-text-muted mt-1">
                {flexible
                  ? "Guests choose how much money to send you. Delivery is not offered."
                  : "If men and women pay different prices, create a separate event for each."}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-text mb-1.5">
                  {flexible ? "Minimum amount (₦, optional)" : "Price per unit (₦) *"}
                </label>
                <input
                  {...register("price_naira", { setValueAs: (v) => (v === "" || v === undefined ? undefined : Number(v)) })}
                  type="number" min="100" step="100" className="input-base" />
                {(priceNaira ?? 0) > 0 && <p className="text-xs text-text-muted mt-1">{formatNaira(nairaToKobo(priceNaira ?? 0))}</p>}
                {errors.price_naira && <p className="text-red-500 text-xs mt-1">{errors.price_naira.message}</p>}
              </div>
              <div>
                <label className="block text-sm font-medium text-text mb-1.5">Total slots</label>
                <input {...register("total_slots", { valueAsNumber: true })}
                  type="number" min="1" placeholder="Unlimited" className="input-base" />
              </div>
            </div>
          </div>

          {/* Deadline & pickup */}
          <div className="card p-6 space-y-5">
            <h2 className="font-semibold text-text">Deadline & Pickup</h2>
            <div>
              <label className="block text-sm font-medium text-text mb-1.5">Payment deadline *</label>
              <input {...register("deadline")} type="datetime-local" min={minDeadline} className="input-base" />
              {errors.deadline && <p className="text-red-500 text-xs mt-1">{errors.deadline.message}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-text mb-1.5">Pickup address *</label>
              <input {...register("pickup_address")} type="text" className="input-base" />
              {errors.pickup_address && <p className="text-red-500 text-xs mt-1">{errors.pickup_address.message}</p>}
            </div>

            {/* Delivery toggle, fixed price only */}
            {!flexible && (
              <div className="rounded-xl border border-border p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium text-text text-sm">Delivery option</div>
                    <div className="text-xs text-text-muted mt-0.5">Allow guests to request delivery</div>
                  </div>
                  <Controller name="delivery_enabled" control={control} render={({ field }) => (
                    <button type="button" onClick={() => field.onChange(!field.value)}
                      className={`w-11 h-6 rounded-full transition-all relative ${field.value ? "bg-brand-green" : "bg-border"}`}>
                      <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all ${field.value ? "left-5" : "left-0.5"}`} />
                    </button>
                  )} />
                </div>
                {deliveryEnabled && (
                  <div className="mt-4 pt-4 border-t border-border">
                    <label className="block text-sm font-medium text-text mb-1.5">Delivery fee (₦)</label>
                    <input {...register("delivery_fee_naira", { valueAsNumber: true, shouldUnregister: true })}
                      type="number" min="0" placeholder="0 for free delivery" className="input-base" />
                    {errors.delivery_fee_naira && <p className="text-red-500 text-xs mt-1">{errors.delivery_fee_naira.message}</p>}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sizes */}
          <div className="card p-6">
            <h2 className="font-semibold text-text mb-4">Available Sizes *</h2>
            <Controller name="size_options" control={control}
              render={({ field }) => <SizeSelector value={field.value} onChange={field.onChange} />} />
            {errors.size_options && <p className="text-red-500 text-xs mt-2">{errors.size_options.message}</p>}
          </div>

          <button type="submit" disabled={isSubmitting}
            className="btn-primary w-full flex items-center justify-center gap-2 py-4">
            {isSubmitting
              ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving...</>
              : <><Save size={18} /> Save changes</>}
          </button>
        </form>
      </div>
    </div>
  );
}