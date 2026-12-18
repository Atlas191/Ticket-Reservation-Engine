import { clearEl, el } from "../utils/dom.js";
import { formatMoney, parseSeatLabel } from "../utils/format.js";

function groupSeatsByRow(seats) {
  const map = new Map();
  for (const seat of seats) {
    const parsed = parseSeatLabel(seat.label);
    if (!map.has(parsed.row)) {
      map.set(parsed.row, []);
    }
    map.get(parsed.row).push({ seat, parsed });
  }

  const rows = Array.from(map.entries()).sort(([rowA], [rowB]) => {
    if (rowA === "Other") return 1;
    if (rowB === "Other") return -1;
    if (rowA.length !== rowB.length) return rowA.length - rowB.length;
    return rowA.localeCompare(rowB);
  });

  for (const [, list] of rows) {
    list.sort((a, b) => {
      if (a.parsed.num !== b.parsed.num) return a.parsed.num - b.parsed.num;
      return a.seat.id - b.seat.id;
    });
  }
  return rows;
}

export function createSeatLegend() {
  return el(
    "div",
    { className: "seat-legend", "aria-label": "Seat status legend" },
    el(
      "span",
      { className: "legend-item" },
      el("span", {
        className: "legend-swatch",
        style: "background: var(--seat-available-bg); border: 1.5px solid var(--seat-available-border); color: var(--seat-available-ink);",
        "aria-hidden": "true",
      }, "A1"),
      "Available"
    ),
    el(
      "span",
      { className: "legend-item" },
      el("span", {
        className: "legend-swatch",
        style: "background: var(--seat-selected-bg); border: 1.5px solid var(--seat-selected-border); color: var(--seat-selected-ink);",
        "aria-hidden": "true",
      }, "✓"),
      "Selected by you"
    ),
    el(
      "span",
      { className: "legend-item" },
      el("span", {
        className: "legend-swatch",
        style: "background: var(--seat-held-bg); border: 1.5px dashed var(--seat-held-border); color: var(--seat-held-ink);",
        "aria-hidden": "true",
      }, "◷"),
      "Held (locked)"
    ),
    el(
      "span",
      { className: "legend-item" },
      el("span", {
        className: "legend-swatch",
        style: "background: var(--seat-booked-bg); border: 1.5px solid var(--seat-booked-border); color: var(--seat-booked-ink); background-image: radial-gradient(var(--seat-booked-border) 1px, transparent 1px); background-size: 6px 6px;",
        "aria-hidden": "true",
      }, "×"),
      "Booked"
    )
  );
}

export function renderSeatMapGrid(container, { seats, selectedIds, onToggleSeat }) {
  clearEl(container);

  if (!Array.isArray(seats) || seats.length === 0) {
    container.appendChild(
      el("p", { className: "muted" }, "No seats were returned for this event.")
    );
    return;
  }

  const rows = groupSeatsByRow(seats);
  const rowsContainer = el("div", { className: "seat-rows", role: "group", "aria-label": "Seat map" });

  rowsContainer.addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    const current = e.target;
    if (!(current instanceof HTMLButtonElement) || !current.classList.contains("seat-btn")) return;

    const rowEl = current.closest(".seat-row");
    if (!rowEl) return;
    const rowButtons = Array.from(rowEl.querySelectorAll(".seat-btn:not(:disabled)"));
    const allRowEls = Array.from(rowsContainer.querySelectorAll(".seat-row"));
    const rowIdx = allRowEls.indexOf(rowEl);

    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      const idx = rowButtons.indexOf(current);
      if (idx === -1) return;
      const nextIdx = e.key === "ArrowRight" ? idx + 1 : idx - 1;
      if (rowButtons[nextIdx]) {
        e.preventDefault();
        rowButtons[nextIdx].focus();
      }
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const colIdx = Array.from(rowEl.querySelectorAll(".seat-btn")).indexOf(current);
      const step = e.key === "ArrowDown" ? 1 : -1;
      for (let r = rowIdx + step; r >= 0 && r < allRowEls.length; r += step) {
        const candidates = Array.from(allRowEls[r].querySelectorAll(".seat-btn"));
        const target = candidates[Math.min(colIdx, candidates.length - 1)];
        if (target && !target.disabled) {
          e.preventDefault();
          target.focus();
          break;
        }
        const firstEnabled = allRowEls[r].querySelector(".seat-btn:not(:disabled)");
        if (firstEnabled) {
          e.preventDefault();
          firstEnabled.focus();
          break;
        }
      }
    }
  });

  for (const [rowName, entries] of rows) {
    const seatsWrap = el("div", { className: "seat-row-seats" });

    for (const { seat } of entries) {
      const isSelected = selectedIds.has(seat.id);
      const status = seat.status;
      const isAvailable = status === "AVAILABLE";

      let className = "seat-btn";
      let glyph = null;
      let ariaLabel = `Seat ${seat.label}, ${status.toLowerCase()}, ${formatMoney(seat.price)}`;

      if (isSelected && isAvailable) {
        className += " seat-btn--selected";
        glyph = el("span", { className: "seat-btn-glyph", "aria-hidden": "true" }, "✓");
        ariaLabel = `Seat ${seat.label}, selected, ${formatMoney(seat.price)}`;
      } else if (status === "HELD") {
        className += " seat-btn--held";
        glyph = el("span", { className: "seat-btn-glyph", "aria-hidden": "true" }, "◷");
        ariaLabel = `Seat ${seat.label}, held by another user`;
      } else if (status === "BOOKED") {
        className += " seat-btn--booked";
        glyph = el("span", { className: "seat-btn-glyph", "aria-hidden": "true" }, "×");
        ariaLabel = `Seat ${seat.label}, booked`;
      }

      const btn = el(
        "button",
        {
          type: "button",
          className,
          disabled: !isAvailable,
          "aria-pressed": isAvailable ? String(isSelected) : null,
          "aria-label": ariaLabel,
          dataset: { seatId: seat.id },
          onClick: () => onToggleSeat(seat),
        },
        glyph,
        el("span", null, seat.label)
      );

      seatsWrap.appendChild(btn);
    }

    rowsContainer.appendChild(
      el(
        "div",
        { className: "seat-row" },
        el("span", { className: "seat-row-label", "aria-hidden": "true" }, rowName),
        seatsWrap
      )
    );
  }

  container.appendChild(rowsContainer);
}
