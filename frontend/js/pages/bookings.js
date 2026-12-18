import { clearEl, el } from "../utils/dom.js";
import { findEventById } from "../api/events.js";
import { listMyBookings } from "../api/bookings.js";
import { getCachedEventById } from "../state/cache.js";
import { isAuthenticated } from "../state/store.js";
import { createBookingCard } from "../components/bookingCard.js";
import { openBookingDetailModal } from "../components/bookingDetailModal.js";
import { openPaymentModal } from "../components/paymentModal.js";
import { openCancelBookingModal } from "../components/cancelBookingModal.js";
import { iconRefresh, iconTicket } from "../components/icons.js";

function renderSkeletonList() {
  return el(
    "div",
    { className: "bookings-list", "aria-busy": "true", "aria-label": "Loading bookings" },
    [0, 1, 2].map(() =>
      el(
        "div",
        { className: "booking-card" },
        el(
          "div",
          { className: "stack-sm" },
          el("div", { className: "skeleton skeleton-title" }),
          el("div", { className: "skeleton skeleton-line", style: "width: 70%;" })
        ),
        el("div", { className: "skeleton skeleton-line", style: "width: 140px; height: 32px;" })
      )
    )
  );
}

export function renderBookingsPage(container, { onRequireAuth }) {
  let bookings = [];
  let loading = true;
  let errorMsg = "";
  let disposed = false;
  let sweeperTimerId = null;
  let cardCleanups = [];

  function runCardCleanups() {
    for (const fn of cardCleanups) {
      try {
        fn();
      } catch {
        // Ignore cleanup errors
      }
    }
    cardCleanups = [];
  }

  if (!isAuthenticated()) {
    clearEl(container);
    container.appendChild(
      el(
        "div",
        { className: "container" },
        el(
          "div",
          { className: "state-panel" },
          el("span", { className: "state-panel-icon" }, iconTicket(22)),
          el("h1", null, "Sign in to view your bookings"),
          el("p", null, "Your active seat holds and booking history appear here once signed in."),
          el(
            "button",
            {
              type: "button",
              className: "btn btn-primary",
              onClick: (e) =>
                onRequireAuth({
                  triggerEl: e.currentTarget,
                  onSuccess: () => renderBookingsPage(container, { onRequireAuth }),
                }),
            },
            "Sign in"
          )
        )
      )
    );
    onRequireAuth({ onSuccess: () => renderBookingsPage(container, { onRequireAuth }) });
    return () => {
      disposed = true;
    };
  }

  async function hydrateMissingEvents(list) {
    const missingIds = Array.from(
      new Set(
        list
          .map((b) => Number(b.event_id))
          .filter((id) => !getCachedEventById(id))
      )
    );
    if (missingIds.length === 0) return;
    await Promise.all(missingIds.map((id) => findEventById(id).catch(() => null)));
    if (!disposed) render();
  }

  async function loadBookings({ silent = false } = {}) {
    if (sweeperTimerId !== null) {
      clearTimeout(sweeperTimerId);
      sweeperTimerId = null;
    }
    if (!silent) {
      loading = true;
      errorMsg = "";
      render();
    }
    try {
      const data = await listMyBookings();
      if (disposed) return;
      bookings = Array.isArray(data) ? data : [];
      loading = false;
      errorMsg = "";
      render();
      hydrateMissingEvents(bookings);
    } catch (err) {
      if (disposed || err?.isAborted) return;
      loading = false;
      if (!silent) {
        errorMsg = err?.message || "Could not load bookings.";
      }
      render();
    }
  }

  function scheduleSweeperCheck() {
    if (sweeperTimerId !== null || disposed) return;
    sweeperTimerId = setTimeout(() => {
      sweeperTimerId = null;
      if (!disposed && document.visibilityState === "visible") {
        loadBookings({ silent: true });
      }
    }, 32_000);
  }

  function handlePay(booking, triggerEl) {
    const ev = getCachedEventById(booking.event_id);
    openPaymentModal({
      booking,
      event: ev,
      triggerEl,
      onBookingChanged: () => loadBookings({ silent: true }),
      onRequestCancel: (b, trig) => handleCancel(b, trig),
    });
  }

  function handleCancel(booking, triggerEl) {
    const ev = getCachedEventById(booking.event_id);
    openCancelBookingModal({
      booking,
      event: ev,
      triggerEl,
      onCancelled: () => loadBookings({ silent: true }),
    });
  }

  function handleInspect(booking, triggerEl) {
    const ev = getCachedEventById(booking.event_id);
    openBookingDetailModal({
      booking,
      event: ev,
      triggerEl,
      onPay: handlePay,
      onCancel: handleCancel,
    });
  }

  function render() {
    runCardCleanups();
    clearEl(container);

    const header = el(
      "div",
      { className: "page-header" },
      el(
        "div",
        null,
        el("h1", null, "My bookings"),
        el("p", { className: "page-subtitle" }, "Your 50 most recent holds and reservations, newest first.")
      ),
      el(
        "button",
        {
          type: "button",
          className: "btn btn-secondary btn-sm",
          onClick: () => loadBookings({ silent: false }),
        },
        iconRefresh(14),
        "Refresh"
      )
    );

    let bodyNode;
    if (loading) {
      bodyNode = renderSkeletonList();
    } else if (errorMsg) {
      bodyNode = el(
        "div",
        { className: "state-panel", role: "alert" },
        el("h2", null, "Could not load bookings"),
        el("p", null, errorMsg),
        el(
          "button",
          { type: "button", className: "btn btn-primary", onClick: () => loadBookings() },
          "Try again"
        )
      );
    } else if (bookings.length === 0) {
      bodyNode = el(
        "div",
        { className: "state-panel" },
        el("span", { className: "state-panel-icon" }, iconTicket(22)),
        el("h2", null, "No bookings yet"),
        el("p", null, "Browse events and hold seats on a seat map to see your reservations here."),
        el("a", { href: "#/events", className: "btn btn-primary" }, "Browse events")
      );
    } else {
      bodyNode = el(
        "div",
        { className: "bookings-list" },
        bookings.map((booking) =>
          createBookingCard({
            booking,
            event: getCachedEventById(booking.event_id),
            onPay: handlePay,
            onCancel: handleCancel,
            onInspect: handleInspect,
            onCountdownExpire: () => {
              loadBookings({ silent: true }).then(() => {
                scheduleSweeperCheck();
              });
            },
            registerCleanup: (fn) => cardCleanups.push(fn),
          })
        )
      );
    }

    container.appendChild(el("div", { className: "container" }, header, bodyNode));
  }

  loadBookings();

  return () => {
    disposed = true;
    runCardCleanups();
    if (sweeperTimerId !== null) clearTimeout(sweeperTimerId);
  };
}
