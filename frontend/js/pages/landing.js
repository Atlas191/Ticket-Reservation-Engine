import { clearEl, el } from "../utils/dom.js";
import { formatCountdown, formatMoney } from "../utils/format.js";
import { isAdmin, isAuthenticated } from "../state/store.js";
import { iconClock, iconRefresh } from "../components/icons.js";

const DEMO_PRICE = 500;
const INITIAL_SEATS = [
  { label: "A1", status: "BOOKED" },
  { label: "A2", status: "AVAILABLE" },
  { label: "A3", status: "AVAILABLE" },
  { label: "A4", status: "AVAILABLE" },
  { label: "A5", status: "HELD" },
  { label: "B1", status: "AVAILABLE" },
  { label: "B2", status: "AVAILABLE" },
  { label: "B3", status: "AVAILABLE" },
  { label: "B4", status: "BOOKED" },
  { label: "B5", status: "AVAILABLE" },
];

export function renderLandingPage(container, { onOpenAuth }) {
  const authed = isAuthenticated();
  const admin = isAdmin();

  let demoSeats = INITIAL_SEATS.map((s) => ({ ...s }));
  const selectedLabels = new Set(["A3", "A4"]);
  let activeHold = null; // { labels: string[], expiresAt: number }
  let eventNotice = "Click seats to test selection, or trigger a concurrent buyer race.";
  let timerId = null;

  function stopTimer() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function startHoldTimer() {
    stopTimer();
    timerId = setInterval(() => {
      if (!activeHold) {
        stopTimer();
        return;
      }
      const remaining = activeHold.expiresAt - Date.now();
      if (remaining <= 0) {
        // Return expired seats to AVAILABLE
        const expiredSet = new Set(activeHold.labels);
        demoSeats = demoSeats.map((s) =>
          expiredSet.has(s.label) ? { ...s, status: "AVAILABLE" } : s
        );
        activeHold = null;
        stopTimer();
        eventNotice = "Hold timer expired — those seats automatically returned to sale.";
        renderInteractivePanel();
      } else {
        const clockEl = document.getElementById("landing-demo-clock");
        if (clockEl) {
          clockEl.textContent = formatCountdown(remaining);
        }
      }
    }, 1000);
  }

  const interactiveContainer = el("div", { className: "landing-demo-mount" });

  function renderInteractivePanel() {
    clearEl(interactiveContainer);

    const chosen = Array.from(selectedLabels);
    const total = chosen.length * DEMO_PRICE;
    const activePhase = activeHold ? 3 : chosen.length > 0 ? 2 : 1;

    const statusSteps = el(
      "div",
      { className: "preview-phases", role: "list", "aria-label": "Reservation lifecycle" },
      [
        { num: 1, title: "Select seats", desc: "Up to 6 available seats" },
        { num: 2, title: "Atomic lock", desc: "Row-level hold on Postgres" },
        { num: 3, title: "Timed checkout", desc: "Confirm or release before 00:00" },
      ].map((step) =>
        el(
          "div",
          {
            role: "listitem",
            className: `preview-phase${activePhase === step.num ? " preview-phase--active" : ""}`,
          },
          el("span", { className: "preview-phase-num", "aria-hidden": "true" }, String(step.num)),
          el(
            "div",
            null,
            el("div", { className: "preview-phase-title" }, step.title),
            el("div", { className: "preview-phase-desc" }, step.desc)
          )
        )
      )
    );

    const renderRow = (rowPrefix) => {
      const rowSeats = demoSeats.filter((s) => s.label.startsWith(rowPrefix));
      return el(
        "div",
        { className: "seat-row" },
        el("span", { className: "seat-row-label", "aria-hidden": "true" }, rowPrefix),
        el(
          "div",
          { className: "seat-row-seats" },
          rowSeats.map((seat) => {
            const isAvailable = seat.status === "AVAILABLE";
            const isSel = isAvailable && selectedLabels.has(seat.label);
            let cls = "seat-btn";
            let glyph = null;
            let aria = `Preview seat ${seat.label}, available`;

            if (isSel) {
              cls += " seat-btn--selected";
              glyph = el("span", { className: "seat-btn-glyph", "aria-hidden": "true" }, "✓");
              aria = `Preview seat ${seat.label}, selected`;
            } else if (seat.status === "HELD") {
              cls += " seat-btn--held";
              glyph = el("span", { className: "seat-btn-glyph", "aria-hidden": "true" }, "◷");
              aria = `Preview seat ${seat.label}, held`;
            } else if (seat.status === "BOOKED") {
              cls += " seat-btn--booked";
              glyph = el("span", { className: "seat-btn-glyph", "aria-hidden": "true" }, "×");
              aria = `Preview seat ${seat.label}, booked`;
            }

            return el(
              "button",
              {
                type: "button",
                className: cls,
                disabled: !isAvailable,
                "aria-pressed": isAvailable ? String(isSel) : null,
                "aria-label": aria,
                onClick: () => {
                  if (!isAvailable) return;
                  if (selectedLabels.has(seat.label)) {
                    selectedLabels.delete(seat.label);
                    eventNotice = `Removed ${seat.label} from your preview selection.`;
                  } else if (selectedLabels.size >= 6) {
                    eventNotice = "Max 6 seats per hold — enforced both in UI and API.";
                  } else {
                    selectedLabels.add(seat.label);
                    eventNotice = `Selected ${seat.label}. Ready to test an atomic hold.`;
                  }
                  renderInteractivePanel();
                },
              },
              glyph,
              el("span", null, seat.label)
            );
          })
        )
      );
    };

    const actionBar = activeHold
      ? el(
          "div",
          { className: "preview-footer" },
          el(
            "div",
            { className: "cluster" },
            el(
              "span",
              { className: "countdown-pill" },
              iconClock(14),
              el("span", null, "Hold timer "),
              el("span", { id: "landing-demo-clock" }, formatCountdown(activeHold.expiresAt - Date.now()))
            ),
            el("span", { className: "muted", style: "font-size: var(--text-xs);" }, `Locked ${activeHold.labels.join(", ")}`)
          ),
          el(
            "div",
            { className: "cluster" },
            el(
              "button",
              {
                type: "button",
                className: "btn btn-primary btn-sm",
                onClick: () => {
                  const set = new Set(activeHold.labels);
                  demoSeats = demoSeats.map((s) =>
                    set.has(s.label) ? { ...s, status: "BOOKED" } : s
                  );
                  eventNotice = `Confirmed ${activeHold.labels.join(", ")} — seats are now BOOKED.`;
                  activeHold = null;
                  stopTimer();
                  renderInteractivePanel();
                },
              },
              "Confirm booking"
            ),
            el(
              "button",
              {
                type: "button",
                className: "btn btn-danger-outline btn-sm",
                onClick: () => {
                  const set = new Set(activeHold.labels);
                  demoSeats = demoSeats.map((s) =>
                    set.has(s.label) ? { ...s, status: "AVAILABLE" } : s
                  );
                  eventNotice = `Cancelled hold on ${activeHold.labels.join(", ")} — seats returned to AVAILABLE.`;
                  activeHold = null;
                  stopTimer();
                  renderInteractivePanel();
                },
              },
              "Release hold"
            )
          )
        )
      : el(
          "div",
          { className: "preview-footer" },
          el(
            "div",
            { className: "cluster" },
            el("strong", { style: "font-size: var(--text-sm);" }, `${chosen.length}/6 selected`),
            chosen.length > 0
              ? el("span", { className: "muted", style: "font-size: var(--text-sm);" }, `· ${formatMoney(total)}`)
              : null
          ),
          el(
            "div",
            { className: "cluster" },
            el(
              "button",
              {
                type: "button",
                className: "btn btn-secondary btn-sm",
                onClick: () => {
                  const target =
                    chosen[0] ||
                    demoSeats.find((s) => s.status === "AVAILABLE")?.label;
                  if (!target) {
                    eventNotice = "No available seats left to race — click Reset demo.";
                    renderInteractivePanel();
                    return;
                  }
                  demoSeats = demoSeats.map((s) =>
                    s.label === target ? { ...s, status: "HELD" } : s
                  );
                  const wasSelected = selectedLabels.delete(target);
                  eventNotice = wasSelected
                    ? `409 Conflict simulation: another buyer locked ${target} milliseconds earlier, so it was removed from your selection.`
                    : `Another buyer just held ${target} — map updated live.`;
                  renderInteractivePanel();
                },
              },
              "Simulate 409 race"
            ),
            el(
              "button",
              {
                type: "button",
                className: "btn btn-primary btn-sm",
                disabled: chosen.length === 0,
                onClick: () => {
                  const labels = Array.from(selectedLabels);
                  const lockSet = new Set(labels);
                  demoSeats = demoSeats.map((s) =>
                    lockSet.has(s.label) ? { ...s, status: "HELD" } : s
                  );
                  selectedLabels.clear();
                  activeHold = {
                    labels,
                    expiresAt: Date.now() + 10 * 60 * 1000,
                  };
                  eventNotice = `Held ${labels.join(", ")} for 10:00. Confirm or release to test state transitions.`;
                  startHoldTimer();
                  renderInteractivePanel();
                },
              },
              "Test hold"
            )
          )
        );

    interactiveContainer.appendChild(
      el(
        "section",
        { className: "preview-workbench", "aria-label": "Interactive reservation playground" },
        el(
          "div",
          { className: "preview-header" },
          el(
            "div",
            null,
            el("h2", { className: "preview-title" }, "Interactive hold sandbox"),
            el("p", { className: "preview-subtitle" }, eventNotice)
          ),
          el(
            "button",
            {
              type: "button",
              className: "btn btn-ghost btn-sm",
              onClick: () => {
                stopTimer();
                activeHold = null;
                demoSeats = INITIAL_SEATS.map((s) => ({ ...s }));
                selectedLabels.clear();
                selectedLabels.add("A3");
                selectedLabels.add("A4");
                eventNotice = "Sandbox reset. Try selecting seats, holding, or simulating a 409 race.";
                renderInteractivePanel();
              },
            },
            iconRefresh(14),
            "Reset"
          )
        ),
        statusSteps,
        el(
          "div",
          { className: "preview-map-box" },
          el("div", { className: "preview-stage" }, "Stage"),
          el("div", { className: "seat-rows" }, renderRow("A"), renderRow("B"))
        ),
        actionBar
      )
    );
  }

  const ctaRow = authed
    ? el(
        "div",
        { className: "landing-cta-row" },
        el("a", { href: "#/events", className: "btn btn-primary btn-lg btn-pill" }, "Browse live events"),
        el("a", { href: "#/bookings", className: "btn btn-secondary btn-lg btn-pill" }, "My bookings"),
        admin
          ? el("a", { href: "#/admin", className: "btn btn-secondary btn-lg btn-pill" }, "Admin panel")
          : null
      )
    : el(
        "div",
        { className: "landing-cta-row" },
        el(
          "button",
          {
            type: "button",
            className: "btn btn-primary btn-lg btn-pill",
            onClick: (e) => onOpenAuth({ mode: "register", triggerEl: e.currentTarget, nextRoute: "/events" }),
          },
          "Create free account"
        ),
        el(
          "button",
          {
            type: "button",
            className: "btn btn-secondary btn-lg btn-pill",
            onClick: (e) => onOpenAuth({ mode: "login", triggerEl: e.currentTarget, nextRoute: "/events" }),
          },
          "I already have one"
        )
      );

  clearEl(container);
  container.appendChild(
    el(
      "div",
      { className: "container landing-page" },
      el(
        "section",
        { className: "landing-center-hero" },
        el("span", { className: "landing-pill-badge" }, "Atomic row locks · Zero double bookings"),
        el(
          "h1",
          { className: "landing-title" },
          "Live event seats held ",
          el("span", { className: "landing-title-accent" }, "without collisions.")
        ),
        el(
          "p",
          { className: "landing-subtitle" },
          "Browse concerts and shows, pick up to 6 seats on a live row-by-row map, and check out under a server-backed countdown timer before seats return to sale."
        ),
        ctaRow
      ),
      interactiveContainer
    )
  );

  renderInteractivePanel();

  return () => {
    stopTimer();
  };
}
