import { clearEl, el } from "../utils/dom.js";
import { CONFIG } from "../config.js";
import { formatMoney } from "../utils/format.js";
import { getRememberedBookingSeats } from "../state/cache.js";
import { listMyBookings, simulatePaymentIfConfigured, startPayment } from "../api/bookings.js";
import { openModal } from "../ui/modal.js";
import { showToast } from "../ui/toast.js";
import { createCountdown } from "./countdown.js";

function buildWebhookCurlSnippet(paymentRef) {
  const payload = JSON.stringify({
    provider_event_id: `evt_${paymentRef}`,
    payment_ref: paymentRef,
    status: "succeeded",
  });
  return [
    `BODY='${payload}'`,
    `SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "<YOUR_WEBHOOK_SECRET>" | awk '{print $2}')`,
    `curl -X POST "${CONFIG.API_BASE_URL}/webhooks/payment" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -H "X-Signature: $SIG" \\`,
    `  -d "$BODY"`,
  ].join("\n");
}

export async function openPaymentModal({
  booking,
  event,
  triggerEl,
  onBookingChanged,
  onRequestCancel,
}) {
  const content = el("div", { className: "stack-md" });
  let pollTimer = null;
  let countdownCtrl = null;
  let closed = false;

  const stopAll = () => {
    closed = true;
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (countdownCtrl) {
      countdownCtrl.stop();
      countdownCtrl = null;
    }
  };

  content.appendChild(
    el("div", { className: "cluster" }, el("span", { className: "spinner" }), el("span", null, "Initializing payment reference…"))
  );

  const modal = openModal({
    title: `Pay for Booking #${booking.id}`,
    body: content,
    triggerEl,
    onClose: stopAll,
    actions: [
      {
        label: "Close",
        className: "btn btn-secondary",
        onClick: (_, ctrl) => ctrl.close(),
      },
    ],
  });

  let payData;
  try {
    payData = await startPayment(booking.id);
  } catch (err) {
    if (closed || err?.isAborted) return;
    clearEl(content);
    content.appendChild(
      el("div", { className: "form-alert", role: "alert" }, err?.message || "Could not start payment.")
    );
    if (err?.status === 409 && onBookingChanged) {
      onBookingChanged();
    }
    return;
  }

  if (closed) return;

  const paymentRef = payData.payment_ref;
  const rememberedSeats = getRememberedBookingSeats(booking.id);

  const statusBanner = el(
    "div",
    { className: "form-alert form-alert--info", role: "status" },
    "Waiting for payment provider confirmation… Checking status every 3 seconds."
  );

  countdownCtrl = createCountdown({
    expiresAt: booking.expires_at,
    labelPrefix: "Hold expires in",
    onExpire: () => {
      pollOnce();
    },
  });

  const copyBtn = el(
    "button",
    {
      type: "button",
      className: "btn btn-secondary btn-sm",
      onClick: async () => {
        try {
          await navigator.clipboard.writeText(paymentRef);
          showToast("Payment reference copied.", { variant: "success" });
        } catch {
          showToast("Copy failed; select the reference manually.", { variant: "warning" });
        }
      },
    },
    "Copy ref"
  );

  const cancelBtn = el(
    "button",
    {
      type: "button",
      className: "btn btn-danger-outline btn-sm",
      onClick: () => {
        modal.close();
        if (onRequestCancel) onRequestCancel(booking, triggerEl);
      },
    },
    "Cancel hold"
  );

  const curlSnippet = buildWebhookCurlSnippet(paymentRef);
  const copyCurlBtn = el(
    "button",
    {
      type: "button",
      className: "btn btn-ghost btn-sm",
      onClick: async () => {
        try {
          await navigator.clipboard.writeText(curlSnippet);
          showToast("Webhook curl command copied.", { variant: "success" });
        } catch {
          showToast("Could not copy command.", { variant: "warning" });
        }
      },
    },
    "Copy curl"
  );

  const webhookDetails = el(
    "details",
    { className: "card-subtle stack-sm" },
    el(
      "summary",
      { style: "cursor: pointer; font-weight: 600; font-size: var(--text-sm);" },
      "How confirmation arrives (developer webhook guide)"
    ),
    el(
      "p",
      { className: "muted", style: "font-size: var(--text-xs);" },
      "The browser cannot sign payment webhooks because the signing secret stays on the server. A developer can simulate the provider callback from a terminal using the backend's webhook secret:"
    ),
    el("pre", { className: "code-block" }, curlSnippet),
    el("div", null, copyCurlBtn)
  );

  const simBtn = CONFIG.PAYMENT_SIMULATOR_PATH
    ? el(
        "button",
        {
          type: "button",
          className: "btn btn-primary btn-sm",
          onClick: async (e) => {
            const btn = e.currentTarget;
            btn.disabled = true;
            try {
              await simulatePaymentIfConfigured(booking.id);
              await pollOnce();
            } catch (err) {
              if (err?.status === 404) {
                statusBanner.className = "form-alert form-alert--warning";
                statusBanner.textContent =
                  "Payment simulator is disabled on the backend (ENABLE_PAYMENT_SIMULATOR=false). Use the webhook guide below to confirm manually.";
                webhookDetails.open = true;
                showToast("Payment simulator is disabled on the backend.", { variant: "warning" });
              } else {
                showToast(err?.message || "Simulation failed.", { variant: "error" });
                btn.disabled = false;
              }
            }
          },
        },
        "Simulate successful payment (demo)"
      )
    : null;

  clearEl(content);
  content.appendChild(statusBanner);
  content.appendChild(el("div", { className: "cluster" }, countdownCtrl.el));
  content.appendChild(
    el(
      "div",
      { className: "kv-list" },
      el(
        "div",
        { className: "kv-row" },
        el("span", { className: "kv-key" }, "Event"),
        el("span", { className: "kv-val" }, event ? event.name : `Event #${booking.event_id}`)
      ),
      rememberedSeats
        ? el(
            "div",
            { className: "kv-row" },
            el("span", { className: "kv-key" }, "Seats (local)"),
            el("span", { className: "kv-val mono" }, rememberedSeats.join(", "))
          )
        : null,
      el(
        "div",
        { className: "kv-row" },
        el("span", { className: "kv-key" }, "Total"),
        el("span", { className: "kv-val" }, formatMoney(booking.total_amount))
      ),
      el(
        "div",
        { className: "kv-row" },
        el("span", { className: "kv-key" }, "Payment ref"),
        el("span", { className: "kv-val mono", style: "word-break: break-all;" }, paymentRef)
      )
    )
  );

  content.appendChild(
    el(
      "div",
      { className: "cluster" },
      copyBtn,
      simBtn,
      cancelBtn
    )
  );

  content.appendChild(webhookDetails);

  async function pollOnce() {
    if (closed) return;
    try {
      const bookings = await listMyBookings({ trackRouteCancel: false });
      const updated = Array.isArray(bookings)
        ? bookings.find((b) => Number(b.id) === Number(booking.id))
        : null;
      if (!updated || updated.status === "HELD") return;

      stopAll();
      cancelBtn.hidden = true;
      if (simBtn) simBtn.hidden = true;

      if (updated.status === "CONFIRMED") {
        statusBanner.className = "form-alert form-alert--success";
        statusBanner.textContent = "Payment confirmed! Your seats are now booked.";
        showToast(`Booking #${booking.id} confirmed!`, { variant: "success" });
      } else if (updated.status === "EXPIRED") {
        statusBanner.className = "form-alert form-alert--warning";
        statusBanner.textContent = "Your hold expired before payment arrived, and the seats returned to sale.";
      } else if (updated.status === "REFUND_REQUIRED") {
        statusBanner.className = "form-alert";
        statusBanner.textContent = "Payment arrived after the hold expired, a refund is needed.";
      } else if (updated.status === "CANCELLED") {
        statusBanner.className = "form-alert form-alert--warning";
        statusBanner.textContent = "This hold was cancelled.";
      }

      if (onBookingChanged) onBookingChanged();
    } catch {
      // Transient polling errors shouldn't break the modal
    }
  }

  pollTimer = setInterval(pollOnce, CONFIG.PAYMENT_POLL_MS);
}
