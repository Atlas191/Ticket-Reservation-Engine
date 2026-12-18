import { el } from "../utils/dom.js";

const STATUS_META = {
  HELD: {
    label: "Held",
    className: "badge badge--held",
    explanation: "Seats are held for you. Complete payment before the timer runs out.",
  },
  HOLD_EXPIRED_PENDING: {
    label: "Hold expired",
    className: "badge badge--expired",
    explanation: "Your hold time has passed and seats are being released back on sale.",
  },
  CONFIRMED: {
    label: "Confirmed",
    className: "badge badge--confirmed",
    explanation: "Payment confirmed. Your seats are booked.",
  },
  EXPIRED: {
    label: "Expired",
    className: "badge badge--expired",
    explanation: "Hold timed out without payment and the seats returned to sale.",
  },
  CANCELLED: {
    label: "Cancelled",
    className: "badge badge--cancelled",
    explanation: "You cancelled this hold and released the seats.",
  },
  REFUND_REQUIRED: {
    label: "Refund required",
    className: "badge badge--refund",
    explanation: "Payment arrived after the hold expired, a refund is needed.",
  },
};

export function isBookingLocallyExpired(booking) {
  if (!booking || booking.status !== "HELD") return false;
  const expiresMs = new Date(booking.expires_at).getTime();
  return Number.isFinite(expiresMs) && expiresMs <= Date.now();
}

export function getBookingStatusMeta(booking) {
  if (isBookingLocallyExpired(booking)) {
    return STATUS_META.HOLD_EXPIRED_PENDING;
  }
  return (
    STATUS_META[booking?.status] || {
      label: String(booking?.status || "Unknown"),
      className: "badge badge--cancelled",
      explanation: "Current booking status.",
    }
  );
}

export function createStatusBadge(booking) {
  const meta = getBookingStatusMeta(booking);
  return el("span", { className: meta.className, title: meta.explanation }, meta.label);
}
