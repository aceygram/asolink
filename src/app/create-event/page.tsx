"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import toast from "react-hot-toast";
import {
  ArrowLeft, X, Image as ImageIcon,
  Info, ArrowRight, Calendar, MapPin, Tag,
} from "lucide-react";
import { createEventSchema, SIZE_WOMEN, SIZE_MEN, SIZE_FREEFORM, type CreateEventFormData } from "@/utils/validators";
import ColourPicker from "@/components/ColourPicker";
import { formatNaira, nairaToKobo } from "@/utils/formatters";
import { createClient } from "@/lib/supabase";

const DEFAULT_SIZES = [SIZE_WOMEN, SIZE_MEN, SIZE_FREEFORM];

// ── Size selector ─────────────────────────────────────────
function SizeSelector({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (size: string) =>
    onChange(value.includes(size) ? value.filter((s) => s !== size) : [...value, size]);

  return (
    <div className="flex flex-wrap gap-2">
      {DEFAULT_SIZES.map((size) => (
        <button
          key={size}
          type="button"
          aria-pressed={value.includes(size)}
          onClick={() => toggle(size)}
          className={`px-4 py-2.5 rounded-xl text-sm font-medium border transition-all ${
            value.includes(size)
              ? "bg-brand-green text-white border-brand-green"
              : "bg-white text-text-muted border-border hover:border-brand-green/50"
          }`}
        >
          {size}
        </button>
      ))}
    </div>
  );
}

// ── Image uploader ────────────────────────────────────────
function ImageUploader({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<string | null>(value);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    // Client-side validation
    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be under 5MB");
      return;
    }

    setUploading(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      // Generate safe filename — never use user-supplied filename directly
      const ext = file.type.split("/")[1]?.replace("jpeg", "jpg") ?? "jpg";
      const safeName = `${user.id}/${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("fabric-images")
        .upload(safeName, file, { upsert: false, contentType: file.type });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from("fabric-images")
        .getPublicUrl(safeName);

      setPreview(urlData.publicUrl);
      onChange(urlData.publicUrl);
      toast.success("Image uploaded!");
    } catch (err) {
      toast.error("Image upload failed. Try again.");
      console.error("[image-upload]", err);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      {preview ? (
        <div className="relative rounded-2xl overflow-hidden border border-border bg-surface-2 aspect-[4/3]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="Fabric preview" className="w-full h-full object-cover" />
          <button
            type="button"
            onClick={() => { setPreview(null); onChange(null); }}
            className="absolute top-3 right-3 w-8 h-8 bg-black/60 rounded-full flex items-center justify-center text-white hover:bg-black/80"
          >
            <X size={14} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="w-full border-2 border-dashed border-border rounded-2xl p-10 flex flex-col items-center gap-3 hover:border-brand-green/50 hover:bg-brand-green/5 transition-all text-center"
        >
          {uploading ? (
            <span className="w-8 h-8 border-2 border-brand-green/30 border-t-brand-green rounded-full animate-spin" />
          ) : (
            <div className="w-12 h-12 bg-surface-2 rounded-2xl flex items-center justify-center">
              <ImageIcon size={22} className="text-text-muted" />
            </div>
          )}
          <div>
            <p className="font-medium text-text">
              {uploading ? "Uploading..." : "Upload fabric photo"}
            </p>
            <p className="text-xs text-text-muted mt-1">PNG, JPG, WEBP up to 5MB</p>
          </div>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
      />
    </div>
  );
}

// ── Main Create Event Page ────────────────────────────────
export default function CreateEventPage() {
  const router = useRouter();
  const [fabricImageUrl, setFabricImageUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    watch,
    formState: { errors },
  } = useForm<CreateEventFormData>({
    resolver: zodResolver(createEventSchema),
    defaultValues: {
      price_type: "fixed",
      size_options: [],
      delivery_enabled: false,
      total_slots: null,
    },
  });

  const deliveryEnabled = watch("delivery_enabled");
  const priceNaira = watch("price_naira");
  const flexible = watch("price_type") === "flexible";

  const onSubmit = async (data: CreateEventFormData) => {
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/create-event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, deadline: new Date(data.deadline).toISOString(), fabric_image_url: fabricImageUrl }),
      });

      const result = await res.json();

      if (!res.ok) {
        toast.error(result.error || "Failed to create event");
        return;
      }

      toast.success("Event created! Your link is ready to share.");
      router.push(`/dashboard/events/${result.event_id}`);
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Min datetime for deadline (tomorrow)
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const minDeadline = tomorrow.toISOString().slice(0, 16);

  return (
    <div className="min-h-screen bg-surface">
      {/* Nav */}
      <nav className="sticky top-0 z-40 bg-white border-b border-border">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center gap-4">
          <Link href="/dashboard" className="text-text-muted hover:text-text transition-colors">
            <ArrowLeft size={20} />
          </Link>
          <h1 className="font-semibold text-text">Create New Event</h1>
        </div>
      </nav>

      <div className="max-w-3xl mx-auto px-4 py-8">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>

          {/* ── Fabric image ─────────────────────── */}
          <div className="card p-6">
            <div className="flex items-center gap-2 mb-4">
              <ImageIcon size={18} className="text-brand-green" />
              <h2 className="font-semibold text-text">Fabric Photo</h2>
            </div>
            <ImageUploader value={fabricImageUrl} onChange={setFabricImageUrl} />
          </div>

          {/* ── Basic info ───────────────────────── */}
          <div className="card p-6 space-y-5">
            <div className="flex items-center gap-2 mb-2">
              <Tag size={18} className="text-brand-green" />
              <h2 className="font-semibold text-text">Event Details</h2>
            </div>

            <div>
              <label className="block text-sm font-medium text-text mb-1.5">Event title *</label>
              <input
                {...register("title")}
                type="text"
                placeholder="e.g. Chioma & Emeka Wedding Aso-Ebi"
                className="input-base"
              />
              {errors.title && <p className="text-red-500 text-xs mt-1">{errors.title.message}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-text mb-1.5">Description <span className="text-text-muted font-normal">(optional)</span></label>
              <textarea
                {...register("description")}
                rows={3}
                placeholder="Add any extra info guests should know..."
                className="input-base resize-none"
              />
              {errors.description && <p className="text-red-500 text-xs mt-1">{errors.description.message}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-text mb-1.5">Tagline <span className="text-text-muted font-normal">(optional — shown on event page)</span></label>
              <input
                {...register("tagline")}
                type="text"
                maxLength={120}
                placeholder="e.g. Owambe vibes only!"
                className="input-base"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-text mb-1.5">Brand colour</label>
              <p className="text-xs text-text-muted mb-2">Used for buttons on your event page</p>
              <Controller
                name="accent_color"
                control={control}
                defaultValue="#0D6E4B"
                render={({ field }) => (
                  <ColourPicker value={field.value ?? "#0D6E4B"} onChange={field.onChange} />
                )}
              />
            </div>

            <div>
              <span className="block text-sm font-medium text-text mb-2">Pricing</span>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { value: "fixed", title: "Fixed price", text: "Everyone pays the same" },
                  { value: "flexible", title: "Freeform", text: "Guests choose the amount" },
                ].map((o) => (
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
                <label className="block text-sm font-medium text-text mb-1.5">{flexible ? "Minimum amount (₦, optional)" : "Price per unit (₦) *"}</label>
                <input
                  {...register("price_naira", { setValueAs: (v) => (v === "" || v === undefined ? undefined : Number(v)) })}
                  type="number"
                  min="100"
                  step="100"
                  placeholder="e.g. 15000"
                  className="input-base"
                />
                {(priceNaira ?? 0) > 0 && (
                  <p className="text-xs text-text-muted mt-1">{formatNaira(nairaToKobo(priceNaira ?? 0))}</p>
                )}
                {errors.price_naira && <p className="text-red-500 text-xs mt-1">{errors.price_naira.message}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium text-text mb-1.5">Total slots <span className="text-text-muted font-normal">(optional)</span></label>
                <input
                  {...register("total_slots", { valueAsNumber: true, setValueAs: (v) => v === "" || isNaN(v) ? null : Number(v) })}
                  type="number"
                  min="1"
                  placeholder="Leave blank for unlimited"
                  className="input-base"
                />
                {errors.total_slots && <p className="text-red-500 text-xs mt-1">{errors.total_slots.message}</p>}
              </div>
            </div>
          </div>

          {/* ── Deadline & location ──────────────── */}
          <div className="card p-6 space-y-5">
            <div className="flex items-center gap-2 mb-2">
              <Calendar size={18} className="text-brand-green" />
              <h2 className="font-semibold text-text">Deadline & Pickup</h2>
            </div>

            <div>
              <label className="block text-sm font-medium text-text mb-1.5">Payment deadline *</label>
              <input
                {...register("deadline")}
                type="datetime-local"
                min={minDeadline}
                className="input-base"
              />
              {errors.deadline && <p className="text-red-500 text-xs mt-1">{errors.deadline.message}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-text mb-1.5">
                <MapPin size={14} className="inline mr-1" />
                Pickup address *
              </label>
              <input
                {...register("pickup_address")}
                type="text"
                placeholder="Where guests can collect their fabric"
                className="input-base"
              />
              {errors.pickup_address && <p className="text-red-500 text-xs mt-1">{errors.pickup_address.message}</p>}
            </div>

            {/* Delivery toggle */}
            {!flexible && <div className="rounded-xl border border-border p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-medium text-text text-sm">Enable delivery option</div>
                  <div className="text-xs text-text-muted mt-0.5">Guests can choose delivery to their address</div>
                </div>
                <Controller
                  name="delivery_enabled"
                  control={control}
                  render={({ field }) => (
                    <button
                      type="button"
                      onClick={() => field.onChange(!field.value)}
                      className={`w-12 h-6 rounded-full transition-all relative ${
                        field.value ? "bg-brand-green" : "bg-border"
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all ${
                          field.value ? "left-6" : "left-0.5"
                        }`}
                      />
                    </button>
                  )}
                />
              </div>

              {deliveryEnabled && (
                <div className="mt-4 pt-4 border-t border-border">
                  <label className="block text-sm font-medium text-text mb-1.5">Delivery fee (₦)</label>
                  <input
                    {...register("delivery_fee_naira", { valueAsNumber: true, shouldUnregister: true })}
                    type="number"
                    min="0"
                    placeholder="0 for free delivery"
                    className="input-base"
                  />
                  {errors.delivery_fee_naira && (
                    <p className="text-red-500 text-xs mt-1">{errors.delivery_fee_naira.message}</p>
                  )}
                </div>
              )}
            </div>}
          </div>

          {/* ── Sizes ────────────────────────────── */}
          <div className="card p-6">
            <div className="flex items-center gap-2 mb-4">
              <h2 className="font-semibold text-text">Available Sizes *</h2>
            </div>
            <Controller
              name="size_options"
              control={control}
              render={({ field }) => (
                <SizeSelector value={field.value} onChange={field.onChange} />
              )}
            />
            {errors.size_options && (
              <p className="text-red-500 text-xs mt-2">{errors.size_options.message}</p>
            )}
          </div>

          {/* ── Platform fee info ────────────────── */}
          <div className="flex items-start gap-3 bg-blue-50 rounded-xl p-4 text-sm">
            <Info size={16} className="text-blue-500 mt-0.5 shrink-0" />
            <p className="text-blue-700">
              AsoLink charges a <strong>3% platform fee</strong> on each payment (deducted automatically).
              Upgrade to Premium to reduce this to 2.5%.
            </p>
          </div>

          {/* ── Submit ───────────────────────────── */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="btn-primary w-full flex items-center justify-center gap-2 text-base py-4"
          >
            {isSubmitting ? (
              <>
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Creating event...
              </>
            ) : (
              <>
                Create event & get shareable link <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}