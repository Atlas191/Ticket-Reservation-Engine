import { clearEl, el } from "../utils/dom.js";
import { formatDateTime, formatMoney, toLocalDateTimeInputValue } from "../utils/format.js";
import { createEvent } from "../api/events.js";
import { isAdmin, isAuthenticated } from "../state/store.js";
import { validateEventCreate } from "../utils/validate.js";
import { showToast } from "../ui/toast.js";
import { iconLock } from "../components/icons.js";

export function renderAdminPage(container, { onRequireAuth }) {
  if (!isAuthenticated()) {
    clearEl(container);
    container.appendChild(
      el(
        "div",
        { className: "container" },
        el(
          "div",
          { className: "state-panel" },
          el("span", { className: "state-panel-icon" }, iconLock(22)),
          el("h1", null, "Administrator sign-in required"),
          el("p", null, "Sign in with an admin account to create events."),
          el(
            "button",
            {
              type: "button",
              className: "btn btn-primary",
              onClick: (e) =>
                onRequireAuth({
                  triggerEl: e.currentTarget,
                  onSuccess: () => renderAdminPage(container, { onRequireAuth }),
                }),
            },
            "Sign in"
          )
        )
      )
    );
    onRequireAuth({ onSuccess: () => renderAdminPage(container, { onRequireAuth }) });
    return () => {};
  }

  if (!isAdmin()) {
    clearEl(container);
    container.appendChild(
      el(
        "div",
        { className: "container" },
        el(
          "div",
          { className: "state-panel", role: "alert" },
          el("span", { className: "state-panel-icon" }, iconLock(22)),
          el("h1", null, "You do not have permission"),
          el("p", null, "Creating events is restricted to administrators (HTTP 403)."),
          el("a", { href: "#/events", className: "btn btn-primary" }, "Back to events")
        )
      )
    );
    return () => {};
  }

  const defaultDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  defaultDate.setSeconds(0, 0);

  const formValues = {
    name: "",
    venue: "",
    starts_at: toLocalDateTimeInputValue(defaultDate),
    rows: "5",
    seats_per_row: "10",
    price: "500.00",
  };
  let fieldErrors = {};
  let formError = "";
  let submitting = false;
  let createdEvent = null;

  function computeLayoutPreview() {
    const r = Number.parseInt(formValues.rows, 10);
    const s = Number.parseInt(formValues.seats_per_row, 10);
    if (!Number.isInteger(r) || !Number.isInteger(s) || r < 1 || r > 20 || s < 5 || s > 50) {
      return "Enter valid row and seat counts to preview capacity.";
    }
    const lastRow = String.fromCharCode(64 + r);
    const range = r === 1 ? "Row A" : `Rows A–${lastRow}`;
    return `${range}, ${s} seats per row = ${r * s} total seats`;
  }

  function render() {
    clearEl(container);

    const previewEl = el("span", { className: "field-hint" }, computeLayoutPreview());

    const bindInput = (key, attrs) => {
      const input = el("input", {
        ...attrs,
        className: "input",
        value: formValues[key],
        disabled: submitting,
        "aria-invalid": fieldErrors[key] ? "true" : null,
        "aria-describedby": fieldErrors[key] ? `admin-err-${key}` : null,
        onInput: (e) => {
          formValues[key] = e.target.value;
          if (key === "rows" || key === "seats_per_row") {
            previewEl.textContent = computeLayoutPreview();
          }
        },
      });
      return input;
    };

    const form = el(
      "form",
      {
        className: "card form-grid",
        novalidate: true,
        onSubmit: async (e) => {
          e.preventDefault();
          const errors = validateEventCreate(formValues);
          if (Object.keys(errors).length > 0) {
            fieldErrors = errors;
            formError = "";
            render();
            return;
          }

          fieldErrors = {};
          formError = "";
          submitting = true;
          render();

          try {
            const payload = {
              name: formValues.name.trim(),
              venue: formValues.venue.trim(),
              starts_at: new Date(formValues.starts_at).toISOString(),
              rows: Number.parseInt(formValues.rows, 10),
              seats_per_row: Number.parseInt(formValues.seats_per_row, 10),
              price: Number(formValues.price).toFixed(2),
            };
            const created = await createEvent(payload);
            createdEvent = created;
            submitting = false;
            showToast(`Event "${created.name}" created.`, { variant: "success" });
            render();
          } catch (err) {
            if (err?.isAborted) return;
            submitting = false;
            if (err?.fieldErrors && Object.keys(err.fieldErrors).length > 0) {
              fieldErrors = err.fieldErrors;
            }
            formError = err?.message || "Could not create event.";
            render();
          }
        },
      },
      el("h2", null, "Create event"),
      formError ? el("div", { className: "form-alert", role: "alert" }, formError) : null,
      el(
        "div",
        { className: "field" },
        el("label", { className: "field-label", for: "ev-name" }, "Event name"),
        bindInput("name", {
          id: "ev-name",
          type: "text",
          required: true,
          minlength: "5",
          maxlength: "100",
          placeholder: "e.g. Arijit Singh Live",
        }),
        el("span", { className: "field-hint" }, "5 to 100 characters, unique across events."),
        fieldErrors.name
          ? el("span", { id: "admin-err-name", className: "field-error" }, fieldErrors.name)
          : null
      ),
      el(
        "div",
        { className: "field" },
        el("label", { className: "field-label", for: "ev-venue" }, "Venue"),
        bindInput("venue", {
          id: "ev-venue",
          type: "text",
          required: true,
          minlength: "5",
          maxlength: "150",
          placeholder: "e.g. Jawaharlal Nehru Stadium, Delhi",
        }),
        el("span", { className: "field-hint" }, "5 to 150 characters."),
        fieldErrors.venue
          ? el("span", { id: "admin-err-venue", className: "field-error" }, fieldErrors.venue)
          : null
      ),
      el(
        "div",
        { className: "form-row-2" },
        el(
          "div",
          { className: "field" },
          el("label", { className: "field-label", for: "ev-starts" }, "Start date & time (local)"),
          bindInput("starts_at", {
            id: "ev-starts",
            type: "datetime-local",
            required: true,
          }),
          el("span", { className: "field-hint" }, "Converted to UTC when submitted."),
          fieldErrors.starts_at
            ? el("span", { id: "admin-err-starts", className: "field-error" }, fieldErrors.starts_at)
            : null
        ),
        el(
          "div",
          { className: "field" },
          el("label", { className: "field-label", for: "ev-price" }, "Seat price (INR)"),
          bindInput("price", {
            id: "ev-price",
            type: "number",
            step: "0.01",
            min: "10.01",
            required: true,
          }),
          el("span", { className: "field-hint" }, `Must be greater than ${formatMoney(10)}.`),
          fieldErrors.price
            ? el("span", { id: "admin-err-price", className: "field-error" }, fieldErrors.price)
            : null
        )
      ),
      el(
        "div",
        { className: "form-row-2" },
        el(
          "div",
          { className: "field" },
          el("label", { className: "field-label", for: "ev-rows" }, "Rows"),
          bindInput("rows", {
            id: "ev-rows",
            type: "number",
            min: "1",
            max: "20",
            step: "1",
            required: true,
          }),
          el("span", { className: "field-hint" }, "1 to 20 rows (A–T)."),
          fieldErrors.rows
            ? el("span", { id: "admin-err-rows", className: "field-error" }, fieldErrors.rows)
            : null
        ),
        el(
          "div",
          { className: "field" },
          el("label", { className: "field-label", for: "ev-seats-per-row" }, "Seats per row"),
          bindInput("seats_per_row", {
            id: "ev-seats-per-row",
            type: "number",
            min: "5",
            max: "50",
            step: "1",
            required: true,
          }),
          el("span", { className: "field-hint" }, "5 to 50 seats per row."),
          fieldErrors.seats_per_row
            ? el("span", { id: "admin-err-seats", className: "field-error" }, fieldErrors.seats_per_row)
            : null
        )
      ),
      previewEl,
      el(
        "div",
        { className: "cluster", style: "justify-content: flex-end;" },
        el(
          "button",
          { type: "submit", className: "btn btn-primary", disabled: submitting },
          submitting ? "Creating event…" : "Create event"
        )
      )
    );

    const sideCard = createdEvent
      ? el(
          "aside",
          { className: "card stack-md", style: "border-color: var(--success-border);" },
          el("span", { className: "badge badge--confirmed", style: "width: fit-content;" }, "Created"),
          el("h2", null, createdEvent.name),
          el(
            "div",
            { className: "kv-list" },
            el(
              "div",
              { className: "kv-row" },
              el("span", { className: "kv-key" }, "Event ID"),
              el("span", { className: "kv-val mono" }, `#${createdEvent.id}`)
            ),
            el(
              "div",
              { className: "kv-row" },
              el("span", { className: "kv-key" }, "Venue"),
              el("span", { className: "kv-val" }, createdEvent.venue)
            ),
            el(
              "div",
              { className: "kv-row" },
              el("span", { className: "kv-key" }, "Starts"),
              el("span", { className: "kv-val" }, formatDateTime(createdEvent.starts_at))
            )
          ),
          el(
            "div",
            { className: "cluster" },
            el("a", { href: `#/events/${createdEvent.id}`, className: "btn btn-primary btn-sm" }, "Open seat map"),
            el("a", { href: "#/events", className: "btn btn-secondary btn-sm" }, "All events")
          )
        )
      : el(
          "aside",
          { className: "card-subtle stack-sm" },
          el("h2", { style: "font-size: var(--text-base);" }, "Seat generation"),
          el(
            "p",
            { className: "muted", style: "font-size: var(--text-sm);" },
            "Seats are generated automatically by the backend on creation (labels A1, A2, …) at the uniform ticket price."
          ),
          el(
            "p",
            { className: "muted", style: "font-size: var(--text-sm);" },
            "Events cannot be edited or deleted once created."
          )
        );

    container.appendChild(
      el(
        "div",
        { className: "container" },
        el(
          "div",
          { className: "page-header" },
          el(
            "div",
            null,
            el("h1", null, "Admin"),
            el("p", { className: "page-subtitle" }, "Create new ticketed events and generate their seat maps.")
          )
        ),
        el("div", { className: "admin-grid" }, form, sideCard)
      )
    );
  }

  render();
  return () => {};
}
