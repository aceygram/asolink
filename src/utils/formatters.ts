// ============================================================
// AsoLink – Formatters
// NGN currency, relative dates, phone numbers, etc.
// ============================================================

/**
 * Format kobo amount to Naira display string.
 * e.g. 2500000 kobo → "₦25,000.00"
 */
export function formatNaira(kobo: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(kobo / 100);
}

/**
 * Convert naira to kobo for Paystack.
 */
export function nairaToKobo(naira: number): number {
  return Math.round(naira * 100);
}

/**
 * Convert kobo to naira.
 */
export function koboToNaira(kobo: number): number {
  return kobo / 100;
}

/**
 * Format a date string as relative time (e.g., "3 days left").
 */
export function formatDeadlineCountdown(deadline: string): {
  text: string;
  isUrgent: boolean;
  isPast: boolean;
} {
  const now = new Date();
  const end = new Date(deadline);
  const diffMs = end.getTime() - now.getTime();

  if (diffMs <= 0) {
    return { text: "Deadline passed", isUrgent: false, isPast: true };
  }

  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const diffHours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const diffMinutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

  if (diffDays > 1) {
    return { text: `${diffDays} days left`, isUrgent: diffDays <= 2, isPast: false };
  } else if (diffDays === 1) {
    return { text: `${diffHours}h ${diffMinutes}m left`, isUrgent: true, isPast: false };
  } else {
    return { text: `${diffHours}h ${diffMinutes}m left`, isUrgent: true, isPast: false };
  }
}

/**
 * Format a date for display.
 * e.g. "14 Dec 2025"
 */
export function formatDate(date: string): string {
  return new Date(date).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Format a datetime for display.
 */
export function formatDateTime(date: string): string {
  return new Date(date).toLocaleString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Generate a URL-safe slug from a title.
 * e.g. "Chioma & Emeka Wedding" → "chioma-emeka-wedding-a3f9"
 */
export function generateSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .trim()
    .slice(0, 40);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base}-${suffix}`;
}

/**
 * Truncate long text with ellipsis.
 */
export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 3) + "...";
}

/**
 * Format order status for display.
 */
export function formatOrderStatus(status: string): { label: string; color: string } {
  const map: Record<string, { label: string; color: string }> = {
    pending: { label: "Awaiting Payment", color: "text-amber-600 bg-amber-50" },
    paid: { label: "Payment Confirmed", color: "text-blue-600 bg-blue-50" },
    confirmed: { label: "Processing", color: "text-purple-600 bg-purple-50" },
    delivered: { label: "Delivered", color: "text-green-600 bg-green-50" },
    disputed: { label: "Under Review", color: "text-red-600 bg-red-50" },
    refunded: { label: "Refunded", color: "text-gray-600 bg-gray-100" },
  };
  return map[status] || { label: status, color: "text-gray-600 bg-gray-100" };
}
