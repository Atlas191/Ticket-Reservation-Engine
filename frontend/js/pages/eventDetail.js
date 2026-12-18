import { clearEl, el } from "../utils/dom.js";
import { CONFIG } from "../config.js";
import { formatDateTime, formatMoney, parseDecimal } from "../utils/format.js";
import { findEventById, getSeatMap, holdSeats } from "../api/events.js";
import {
  clearSelection,
  getState,
  isAuthenticated,
  setRateLimitSeconds,
  setSelectionForEvent,
  subscribe,
} from "../state/store.js";
import { rememberBookingSeats } from "../state/cache.js";
import { showToast } from "../ui/toast.js";
import { createSeatLegend, renderSeatMapGrid } from "../components/seatMap.js";
import { openHoldReviewModal } from "../components/holdReviewModal.js";
import { openRateLimitModal } from "../components/rateLimitModal.js";
import { openPaymentModal } from "../components/paymentModal.js";
import { openCancelBookingModal } from "../components/cancelBookingModal.js";
import { createCountdown } from "../components/countdown.js";
import { iconCalendar, iconMapPin, iconRefresh } from "../components/icons.js";

export function renderEventDetailPage(container, { eventId, onRequireAuth }) {
  const numericId = Number.parseInt(String(eventId), 10);
  if (!Number.isInteger(numericId) || numericId <= 0 || String(numericId) !== String(eventId)) {
    clearEl(container);
    container.appendChild(
      el(
        "div",
        { className: "container" },
        el(
          "div",
          { className: "state-panel" },
          el("h1", null, "Event not found"),
          el("p", null, "The event ID in the URL is invalid."),
          el("a", { href: "#/events", className: "btn btn-primary" }, "Back to events")
        )
      )
    );
    return () => {};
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
          el("h1", null, "Sign in to view seat map"),
          el("p", null, "You need to sign in before viewing seats or creating a hold."),
          el(
            "button",
            {
              type: "button",
              className: "btn btn-primary",
              onClick: (e) =>
                onRequireAuth({
                  triggerEl: e.currentTarget,
                  onSuccess: () => renderEventDetailPage(container, { eventId, onRequireAuth }),
                }),
            },
            "Sign in"
          )
        )
      )
    );
    onRequireAuth({ onSuccess: () => renderEventDetailPage(container, { eventId, onRequireAuth }) });
    return () => {};
  }

  let eventMeta = null;
  let seats = [];
  let loading = true;
  let notFound = false;
  let errorMsg = "";
  let conflictNotice = "";
  let limitNotice = "";
  let lastUpdated = null;
  let activeBooking = null;
  let activeCountdown = null;
  let disposed = false;
  let pollIntervalId = null;
  let rateLimitTickId = null;

  const selectedMap = new Map(); // id -> SeatOut

  // Restore selection if returning to same event
  const prevSel = getState().selection;
  if (prevSel.eventId === numericId && prevSel.seatsById) {
    for (const [k, v] of Object.entries(prevSel.seatsById)) {
      selectedMap.set(Number(k), v);
    }
  }

  function syncSelectionToStore() {
    const obj = {};
    for (const [id, seat] of selectedMap.entries()) {
      obj[id] = seat;
    }
    setSelectionForEvent(numericId, obj);
  }

  function stopCountdown() {
    if (activeCountdown) {
      activeCountdown.stop();
      activeCountdown = null;
    }
  }

  async function loadAll({ silent = false } = {}) {
    if (!silent) {
      loading = true;
      errorMsg = "";
      render();
    }
    try {
      const [seatList, ev] = await Promise.all([
        getSeatMap(numericId),
        eventMeta ? Promise.resolve(eventMeta) : findEventById(numericId),
      ]);
      if (disposed) return;

      eventMeta = ev;
      seats = Array.isArray(seatList) ? seatList : [];
      lastUpdated = new Date();
      loading = false;
      notFound = false;
      errorMsg = "";

      // Drop any selected seats that are no longer AVAILABLE
      const takenLabels = [];
      const byId = new Map(seats.map((s) => [s.id, s]));
      for (const [id, selSeat] of Array.from(selectedMap.entries())) {
        const fresh = byId.get(id);
        if (!fresh || fresh.status !== "AVAILABLE") {
          takenLabels.push(selSeat.label);
          selectedMap.delete(id);
        } else {
          selectedMap.set(id, fresh);
        }
      }
      if (takenLabels.length > 0 && silent) {
        conflictNotice = `Seats ${takenLabels.join(", ")} are no longer available and were removed from your selection.`;
      }
      syncSelectionToStore();
      render();
    } catch (err) {
      if (disposed || err?.isAborted) return;
      loading = false;
      if (err?.status === 404) {
        notFound = true;
      } else if (!silent) {
        errorMsg = err?.message || "Could not load seat map.";
      }
      render();
    }
  }

  function toggleSeat(seat) {
    if (seat.status !== "AVAILABLE") return;
    conflictNotice = "";
    limitNotice = "";

    if (selectedMap.has(seat.id)) {
      selectedMap.delete(seat.id);
    } else {
      if (selectedMap.size >= CONFIG.MAX_HOLD_SEATS) {
        limitNotice = `You can hold at most ${CONFIG.MAX_HOLD_SEATS} seats per booking.`;
        showToast(limitNotice, { variant: "warning" });
        render();
        return;
      }
      selectedMap.set(seat.id, seat);
    }
    syncSelectionToStore();
    render();
  }

  async function handleHoldClick(triggerEl) {
    const chosen = Array.from(selectedMap.values());
    if (chosen.length === 0) return;

    const result = await openHoldReviewModal({
      event: eventMeta,
      seats: chosen,
      triggerEl,
      onConfirm: () => holdSeats(numericId, chosen.map((s) => s.id)),
    });

    if (!result || disposed) return;

    if (result.error) {
      const err = result.error;
      if (err.status === 409) {
        const prevChosen = new Map(selectedMap);
        await loadAll({ silent: true });
        const byId = new Map(seats.map((s) => [s.id, s]));
        const unavailableLabels = [];
        for (const [id, s] of prevChosen.entries()) {
          const fresh = byId.get(id);
          if (!fresh || fresh.status !== "AVAILABLE") {
            unavailableLabels.push(s.label);
            selectedMap.delete(id);
          }
        }
        syncSelectionToStore();
        conflictNotice =
          unavailableLabels.length > 0
            ? `Seats ${unavailableLabels.join(", ")} were just taken by another user and removed from your selection.`
            : "One or more selected seats were just taken. The seat map has been refreshed.";
        showToast(conflictNotice, { variant: "warning", durationMs: 6000 });
        render();
      } else if (err.status === 429) {
        const waitSec = err.retryAfter || 60;
        setRateLimitSeconds(waitSec);
        openRateLimitModal({
          seconds: waitSec,
          message: err.message,
          triggerEl,
        });
        render();
      }
      return;
    }

    // Success: 201 BookingOut
    const booking = result;
    const heldLabels = chosen.map((s) => s.label);
    rememberBookingSeats(booking.id, heldLabels);
    selectedMap.clear();
    clearSelection();
    conflictNotice = "";
    limitNotice = "";
    activeBooking = booking;
    showToast(`Held seats ${heldLabels.join(", ")} (Booking #${booking.id}).`, { variant: "success" });
    await loadAll({ silent: true });
  }

  function getRateLimitRemainingSec() {
    const until = getState().rateLimitUntil;
    if (!until || until <= Date.now()) return 0;
    return Math.ceil((until - Date.now()) / 1000);
  }

  function render() {
    clearEl(container);
    stopCountdown();

    if (loading) {
      container.appendChild(
        el(
          "div",
          { className: "container stack-md" },
          el("div", { className: "skeleton skeleton-title" }),
          el("div", { className: "skeleton skeleton-line", style: "width: 45%;" }),
          el("div", { className: "seat-map-panel" }, el("div", { className: "skeleton", style: "height: 260px;" }))
        )
      );
      return;
    }

    if (notFound) {
      container.appendChild(
        el(
          "div",
          { className: "container" },
          el(
            "div",
            { className: "state-panel" },
            el("h1", null, "Event not found"),
            el("p", null, "This event does not exist or could not be loaded."),
            el("a", { href: "#/events", className: "btn btn-primary" }, "Back to events")
          )
        )
      );
      return;
    }

    if (errorMsg) {
      container.appendChild(
        el(
          "div",
          { className: "container" },
          el(
            "div",
            { className: "state-panel", role: "alert" },
            el("h1", null, "Could not load seat map"),
            el("p", null, errorMsg),
            el(
              "div",
              { className: "cluster" },
              el("button", { type: "button", className: "btn btn-primary", onClick: () => loadAll() }, "Try again"),
              el("a", { href: "#/events", className: "btn btn-secondary" }, "Back to events")
            )
          )
        )
      );
      return;
    }

    const availableCount = seats.filter((s) => s.status === "AVAILABLE").length;
    const chosen = Array.from(selectedMap.values());
    const totalAmount = chosen.reduce((sum, s) => sum + parseDecimal(s.price), 0);
    const rateLimitSec = getRateLimitRemainingSec();

    const breadcrumb = el(
      "nav",
      { className: "breadcrumb", "aria-label": "Breadcrumb" },
      el("a", { href: "#/events" }, "Events"),
      el("span", { "aria-hidden": "true" }, "/"),
      el("span", null, eventMeta ? eventMeta.name : `Event #${numericId}`)
    );

    const header = el(
      "div",
      { className: "page-header" },
      el(
        "div",
        null,
        el("h1", null, eventMeta ? eventMeta.name : `Event #${numericId}`),
        el(
          "div",
          { className: "cluster muted", style: "margin-top: var(--space-2); font-size: var(--text-sm);" },
          eventMeta
            ? el("span", { className: "event-meta-row" }, iconMapPin(15), eventMeta.venue)
            : null,
          eventMeta
            ? el("span", { className: "event-meta-row" }, iconCalendar(15), formatDateTime(eventMeta.starts_at))
            : null,
          el("span", null, `${availableCount} of ${seats.length} seats available`)
        )
      ),
      el(
        "div",
        { className: "cluster" },
        lastUpdated
          ? el(
              "span",
              { className: "muted", style: "font-size: var(--text-xs);" },
              `Updated ${lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`
            )
          : null,
        el(
          "button",
          {
            type: "button",
            className: "btn btn-secondary btn-sm",
            onClick: () => loadAll({ silent: true }),
          },
          iconRefresh(14),
          "Refresh map"
        )
      )
    );

    let activeHoldCard = null;
    if (activeBooking && activeBooking.status === "HELD") {
      activeCountdown = createCountdown({
        expiresAt: activeBooking.expires_at,
        labelPrefix: "Hold expires in",
      });
      activeHoldCard = el(
        "div",
        { className: "card", style: "margin-bottom: var(--space-4); border-color: var(--success-border);" },
        el(
          "div",
          { className: "spread" },
          el(
            "div",
            { className: "stack-xs" },
            el(
              "div",
              { className: "cluster" },
              el("strong", null, `Booking #${activeBooking.id} held`),
              activeCountdown.el
            ),
            el(
              "p",
              { className: "muted", style: "font-size: var(--text-sm);" },
              `Total ${formatMoney(activeBooking.total_amount)}. Complete payment before expiry or manage it in My bookings.`
            )
          ),
          el(
            "div",
            { className: "cluster" },
            el(
              "button",
              {
                type: "button",
                className: "btn btn-primary btn-sm",
                onClick: (e) =>
                  openPaymentModal({
                    booking: activeBooking,
                    event: eventMeta,
                    triggerEl: e.currentTarget,
                    onBookingChanged: () => {
                      activeBooking = null;
                      loadAll({ silent: true });
                    },
                    onRequestCancel: (b, trig) =>
                      openCancelBookingModal({
                        booking: b,
                        event: eventMeta,
                        triggerEl: trig,
                        onCancelled: () => {
                          activeBooking = null;
                          loadAll({ silent: true });
                        },
                      }),
                  }),
              },
              "Pay now"
            ),
            el("a", { href: "#/bookings", className: "btn btn-secondary btn-sm" }, "My bookings")
          )
        )
      );
    }

    const mapScroll = el("div", { className: "seat-map-scroll" });
    renderSeatMapGrid(mapScroll, {
      seats,
      selectedIds: new Set(selectedMap.keys()),
      onToggleSeat: toggleSeat,
    });

    const mapPanel = el(
      "section",
      { className: "seat-map-panel", "aria-label": "Auditorium seat map" },
      createSeatLegend(),
      el("div", { className: "stage-banner" }, "Stage / Screen"),
      mapScroll
    );

    const summaryBar = el(
      "aside",
      { className: "seat-summary-bar", "aria-label": "Selected seats summary" },
      el(
        "div",
        { className: "stack-xs" },
        el(
          "div",
          { className: "seat-summary-list" },
          el("strong", { style: "font-size: var(--text-sm);" }, `Selected (${chosen.length}/${CONFIG.MAX_HOLD_SEATS}):`),
          chosen.length > 0
            ? chosen.map((s) => el("span", { className: "seat-chip" }, s.label))
            : el("span", { className: "muted", style: "font-size: var(--text-sm);" }, "Tap any available seat")
        ),
        chosen.length > 0
          ? el("div", { className: "muted", style: "font-size: var(--text-sm);" }, "Total: ", el("strong", { style: "color: var(--ink);" }, formatMoney(totalAmount)))
          : null,
        rateLimitSec > 0
          ? el("div", { className: "field-error" }, `Rate limited — hold re-enabled in ${rateLimitSec}s`)
          : null
      ),
      el(
        "div",
        { className: "cluster" },
        chosen.length > 0
          ? el(
              "button",
              {
                type: "button",
                className: "btn btn-ghost btn-sm",
                onClick: () => {
                  selectedMap.clear();
                  clearSelection();
                  limitNotice = "";
                  render();
                },
              },
              "Clear"
            )
          : null,
        el(
          "button",
          {
            type: "button",
            className: "btn btn-primary",
            disabled: chosen.length === 0 || rateLimitSec > 0,
            onClick: (e) => handleHoldClick(e.currentTarget),
          },
          rateLimitSec > 0 ? `Hold seats (${rateLimitSec}s)` : "Hold seats"
        )
      )
    );

    container.appendChild(
      el(
        "div",
        { className: "container" },
        breadcrumb,
        header,
        activeHoldCard,
        conflictNotice
          ? el("div", { className: "form-alert form-alert--warning", role: "alert", style: "margin-bottom: var(--space-4);" }, conflictNotice)
          : null,
        limitNotice
          ? el("div", { className: "form-alert form-alert--info", role: "status", style: "margin-bottom: var(--space-4);" }, limitNotice)
          : null,
        mapPanel,
        summaryBar
      )
    );
  }

  const handleVisibility = () => {
    if (document.visibilityState === "visible" && !disposed) {
      loadAll({ silent: true });
    }
  };

  document.addEventListener("visibilitychange", handleVisibility);

  pollIntervalId = setInterval(() => {
    if (document.visibilityState === "visible" && !disposed) {
      loadAll({ silent: true });
    }
  }, CONFIG.SEAT_MAP_POLL_MS);

  const unsubscribeRateLimit = subscribe((state) => {
    if (state.rateLimitUntil > Date.now() && rateLimitTickId === null) {
      rateLimitTickId = setInterval(() => {
        if (disposed || getRateLimitRemainingSec() <= 0) {
          clearInterval(rateLimitTickId);
          rateLimitTickId = null;
        }
        if (!disposed) render();
      }, 1000);
    }
  });

  if (getRateLimitRemainingSec() > 0) {
    rateLimitTickId = setInterval(() => {
      if (disposed || getRateLimitRemainingSec() <= 0) {
        clearInterval(rateLimitTickId);
        rateLimitTickId = null;
      }
      if (!disposed) render();
    }, 1000);
  }

  loadAll();

  return () => {
    disposed = true;
    stopCountdown();
    document.removeEventListener("visibilitychange", handleVisibility);
    if (pollIntervalId !== null) clearInterval(pollIntervalId);
    if (rateLimitTickId !== null) clearInterval(rateLimitTickId);
    unsubscribeRateLimit();
  };
}
