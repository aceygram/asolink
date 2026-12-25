// ============================================================
// AsoLink – Validation Schemas (Zod)
// Used both client-side (react-hook-form) and server-side.
// ============================================================

import { z } from "zod";

// ── Nigerian phone number ─────────────────────────────────
const NIGERIAN_PHONE_REGEX = /^(\+?234|0)(7[0-9]|8[0-1]|9[0-1])[0-9]{8}$/;

export const nigerianPhone = z
  .string()
  .trim()
  .regex(NIGERIAN_PHONE_REGEX, "Enter a valid Nigerian phone number (e.g. 08012345678)");

// ── BVN ───────────────────────────────────────────────────
export const bvnSchema = z
  .string()
  .trim()
  .regex(/^\d{11}$/, "BVN must be exactly 11 digits");

// ── Auth schemas ──────────────────────────────────────────
export const signupSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  phone: nigerianPhone,
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[0-9]/, "Password must contain at least one number"),
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});

export const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

// ── Host onboarding ───────────────────────────────────────
export const hostProfileSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Full name is required")
    .max(100, "Name is too long"),
  phone: nigerianPhone,
});

export const kycSchema = z.object({
  bvn: bvnSchema,
  bank_code: z.string().min(3, "Select your bank"),
  bank_account_number: z
    .string()
    .trim()
    .regex(/^\d{10}$/, "Account number must be exactly 10 digits"),
});

export const SIZE_WOMEN = "Women standard (4–5 yards)";
export const SIZE_MEN = "Men standard (4 yards)";
export const SIZE_FREEFORM = "Freeform (enter your yards)";

// ── Event creation ────────────────────────────────────────
export const createEventSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Event title is required")
    .max(100, "Title is too long"),
  description: z.string().max(500, "Description is too long").optional(),
  price_type: z.enum(["fixed", "flexible"]),
  // Fixed: the price. Flexible: optional minimum (defaults to ₦100)
  price_naira: z
    .number()
    .min(100, "Minimum price is ₦100")
    .max(500000, "Maximum price is ₦500,000")
    .optional(),
  deadline: z
    .string()
    .refine((d) => new Date(d) > new Date(), "Deadline must be in the future"),
  pickup_address: z.string().trim().min(5, "Enter a valid pickup address"),
  size_options: z
    .array(z.string().refine((s) => [SIZE_WOMEN, SIZE_MEN, SIZE_FREEFORM].includes(s), "Unknown size"))
    .min(1, "Select at least one size option")
    .max(3, "Too many size options"),
  accent_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Invalid colour").optional(),
  tagline: z.string().trim().max(120, "Tagline too long").optional(),
  delivery_enabled: z.boolean(),
  delivery_fee_naira: z
    .number()
    .min(0, "Delivery fee cannot be negative")
    .optional(),
  total_slots: z
    .any()
    .transform((v): number | null => {
      if (v === null || v === undefined || v === "") return null;
      const n = typeof v === "number" ? v : Number(v);
      if (isNaN(n)) return null;
      return n;
    })
    .pipe(
      z.number().int().min(1, "Minimum 1 slot").max(10000, "Too many slots").nullable()
    ),
}).refine(
  (data) => data.price_type === "flexible" || !data.delivery_enabled || data.delivery_fee_naira !== undefined,
  {
    message: "Enter a delivery fee (can be 0 for free delivery)",
    path: ["delivery_fee_naira"],
  }
).refine((data) => data.price_type === "flexible" || data.price_naira !== undefined, {
  message: "Enter a price",
  path: ["price_naira"],
});

// ── Order / checkout ──────────────────────────────────────
export const orderSchema = z.object({
  guest_name: z
    .string()
    .trim()
    .min(2, "Enter your full name")
    .max(100, "Name is too long"),
  guest_phone: nigerianPhone,
  guest_whatsapp: nigerianPhone.or(z.literal("")).optional(),
  guest_email: z.string().email("Enter a valid email").optional().or(z.literal("")),
  size: z.string().min(1, "Select a size"),
  delivery_type: z.enum(["pickup", "delivery"]),
  delivery_address: z.string().max(300, "Address is too long").optional(),
  size_yards: z.number().min(0.5, "Minimum 0.5 yards").max(50, "Maximum 50 yards").optional(),
  amount_naira: z.number().max(500000, "Maximum is ₦500,000").optional(),
}).refine(
  (data) =>
    data.delivery_type === "pickup" ||
    (data.delivery_address && data.delivery_address.trim().length >= 5),
  {
    message: "Enter your delivery address",
    path: ["delivery_address"],
  }
);

// ── Admin: dispute resolution ─────────────────────────────
export const disputeResolutionSchema = z.object({
  order_id: z.string().uuid(),
  resolution: z.enum(["refund", "release"]),
  notes: z.string().max(500, "Notes are too long").optional(),
});

// Types inferred from schemas
export type SignupFormData = z.infer<typeof signupSchema>;
export type LoginFormData = z.infer<typeof loginSchema>;
export type HostProfileFormData = z.infer<typeof hostProfileSchema>;
export type KYCFormData = z.infer<typeof kycSchema>;
export type CreateEventFormData = z.infer<typeof createEventSchema>;
export type OrderFormData = z.infer<typeof orderSchema>;