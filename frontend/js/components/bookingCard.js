import { el } from "../utils/dom.js";
import { formatDateTime, formatMoney } from "../utils/format.js";
import { getRememberedBookingSeats } from "../state/cache.js";
import { createStatusBadge, getBookingStatusMeta, isBookingLocallyExpired } from "./statusBadge.js";
import { createCountdown } from "./countdown.js";

export function createBookingCard({
  booking,
  event,
  onPay,
  onCancel,
  onInspect,
  onCountdownExpire,
  registerCleanup,
}) {
  const locallyExpired = isBookingLocallyExpired(booking);
  const canPay = booking.status === "HELD" && !locallyExpired;
  const canCancel = booking.status === "HELD";
  const rememberedSeats = getRememberedBookingSeats(booking.id);
  const meta = getBookingStatusMeta(booking);

  let countdownCtrl = null;
  if (booking.status === "HELD" && !locallyExpired) {
    countdownCtrl = createCountdown({
      expiresAt: booking.expires_at,
      labelPrefix: "Expires in",
      onExpire: () => {
        if (onCountdownExpire) onCountdownExpire(booking);
      },
    });
    if (registerCleanup) {
      registerCleanup(() => countdownCtrl.stop());
    }
  }

  const eventTitle = event ? event.name : `Event #${booking.event_id}`;

  return el(
    "article",
    { className: "booking-card" },
    el(
      "div",
      { className: "stack-sm" },
      el(
        "div",
        { className: "cluster" },
        el("h3", null, eventTitle),
        createStatusBadge(booking),
        countdownCtrl ? countdownCtrl.el : null
      ),
      el(
        "div",
        { className: "cluster muted", style: "font-size: var(--text-sm);" },
        el("span", { className: "mono" }, `Booking #${booking.id}`),
        el("span", null, "·"),
        el("strong", { style: "color: var(--ink);" }, formatMoney(booking.total_amount)),
        el("span", null, "·"),
        el("span", null, `Hold until ${formatDateTime(booking.expires_at)}`)
      ),
      rememberedSeats
        ? el(
            "p",
            { className: "muted", style: "font-size: var(--text-xs);" },
            "Seats (remembered in this browser): ",
            el("span", { className: "mono" }, rememberedSeats.join(", "))
          )
        : null,
      el("p", { className: "muted", style: "font-size: var(--text-xs);" }, meta.explanation)
    ),
    el(
      "div",
      { className: "booking-card-actions" },
      el(
        "button",
        {
          type: "button",
          className: "btn btn-secondary btn-sm",
          onClick: (e) => onInspect(booking, e.currentTarget),
        },
        "Details"
      ),
      canPay
        ? el(
            "button",
            {
              type: "button",
              className: "btn btn-primary btn-sm",
              onClick: (e) => onPay(booking, e.currentTarget),
            },
            "Pay"
          )
        : null,
      canCancel
        ? el(
            "button",
            {
              type: "button",
              className: "btn btn-danger-outline btn-sm",
              onClick: (e) => onCancel(booking, e.currentTarget),
            },
            "Cancel"
          )
        : null
    )
  );
}
