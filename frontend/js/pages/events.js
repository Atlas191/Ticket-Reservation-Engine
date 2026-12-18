import { clearEl, el } from "../utils/dom.js";
import { CONFIG } from "../config.js";
import { listEvents } from "../api/events.js";
import { isAdmin, isAuthenticated } from "../state/store.js";
import { createEventCard } from "../components/eventCard.js";
import { iconCalendar, iconRefresh } from "../components/icons.js";

function renderSkeletonGrid() {
  return el(
    "div",
    { className: "events-grid", "aria-busy": "true", "aria-label": "Loading events" },
    [0, 1, 2].map(() =>
      el(
        "div",
        { className: "event-card" },
        el(
          "div",
          { className: "stack-sm" },
          el("div", { className: "skeleton skeleton-title" }),
          el("div", { className: "skeleton skeleton-line", style: "width: 80%;" }),
          el("div", { className: "skeleton skeleton-line", style: "width: 55%;" })
        ),
        el("div", { className: "skeleton skeleton-line", style: "width: 110px; height: 32px;" })
      )
    )
  );
}

export function renderEventsPage(container, { onRequireAuth }) {
  let skip = 0;
  let limit = CONFIG.EVENTS_PAGE_SIZES[0];
  let filterText = "";
  let pageData = null;
  let loading = true;
  let errorMsg = "";
  let disposed = false;

  if (!isAuthenticated()) {
    clearEl(container);
    container.appendChild(
      el(
        "div",
        { className: "container" },
        el(
          "div",
          { className: "state-panel" },
          el("span", { className: "state-panel-icon" }, iconCalendar(22)),
          el("h1", null, "Sign in to browse events"),
          el("p", null, "Events and seat availability are shown to signed-in users."),
          el(
            "button",
            {
              type: "button",
              className: "btn btn-primary",
              onClick: (e) => onRequireAuth({ triggerEl: e.currentTarget, onSuccess: () => renderEventsPage(container, { onRequireAuth }) }),
            },
            "Sign in"
          )
        )
      )
    );
    onRequireAuth({ onSuccess: () => renderEventsPage(container, { onRequireAuth }) });
    return () => {
      disposed = true;
    };
  }

  async function loadPage(force = false) {
    loading = true;
    errorMsg = "";
    render();
    try {
      const data = await listEvents({ skip, limit, force });
      if (disposed) return;
      pageData = data;
      loading = false;
      render();
    } catch (err) {
      if (disposed || err?.isAborted) return;
      loading = false;
      errorMsg = err?.message || "Failed to load events.";
      render();
    }
  }

  function render() {
    clearEl(container);
    const total = Number(pageData?.total || 0);
    const items = Array.isArray(pageData?.items) ? pageData.items : [];
    const query = filterText.trim().toLowerCase();
    const filtered = query
      ? items.filter(
          (ev) =>
            ev.name.toLowerCase().includes(query) ||
            ev.venue.toLowerCase().includes(query)
        )
      : items;

    const filterInput = el("input", {
      id: "events-page-filter",
      type: "search",
      className: "input",
      placeholder: "Filter loaded page by name or venue…",
      value: filterText,
      onInput: (e) => {
        filterText = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const nextInput = document.getElementById("events-page-filter");
        if (nextInput) {
          nextInput.focus();
          if (typeof pos === "number") nextInput.setSelectionRange(pos, pos);
        }
      },
    });

    const limitSelect = el(
      "select",
      {
        id: "events-page-limit",
        className: "select",
        onChange: (e) => {
          limit = Number(e.target.value);
          skip = 0;
          loadPage(false);
        },
      },
      CONFIG.EVENTS_PAGE_SIZES.map((size) =>
        el(
          "option",
          { value: size, selected: size === limit ? true : null },
          `${size} per page`
        )
      )
    );

    const header = el(
      "div",
      { className: "page-header" },
      el(
        "div",
        null,
        el("h1", null, "Events"),
        el("p", { className: "page-subtitle" }, "Select an event to view its live seat map and reserve seats.")
      ),
      el(
        "div",
        { className: "cluster" },
        el(
          "button",
          {
            type: "button",
            className: "btn btn-secondary btn-sm",
            onClick: () => loadPage(true),
          },
          iconRefresh(14),
          "Refresh"
        ),
        isAdmin()
          ? el("a", { href: "#/admin", className: "btn btn-primary btn-sm" }, "Create event")
          : null
      )
    );

    const toolbar = el(
      "div",
      { className: "toolbar" },
      el(
        "div",
        { className: "field toolbar-filter" },
        el("label", { className: "field-label", for: "events-page-filter" }, "Filter this page (loaded results only)"),
        filterInput
      ),
      el(
        "div",
        { className: "toolbar-controls" },
        el(
          "div",
          { className: "field" },
          el("label", { className: "field-label", for: "events-page-limit" }, "Page size"),
          limitSelect
        )
      )
    );

    let bodyNode;
    if (loading) {
      bodyNode = renderSkeletonGrid();
    } else if (errorMsg) {
      bodyNode = el(
        "div",
        { className: "state-panel", role: "alert" },
        el("h2", null, "Could not load events"),
        el("p", null, errorMsg),
        el(
          "button",
          { type: "button", className: "btn btn-primary", onClick: () => loadPage(true) },
          "Try again"
        )
      );
    } else if (total === 0) {
      bodyNode = el(
        "div",
        { className: "state-panel" },
        el("span", { className: "state-panel-icon" }, iconCalendar(22)),
        el("h2", null, "No events scheduled yet"),
        el("p", null, "Check back soon, or create an event if you are an administrator."),
        isAdmin()
          ? el("a", { href: "#/admin", className: "btn btn-primary" }, "Create first event")
          : null
      );
    } else if (filtered.length === 0) {
      bodyNode = el(
        "div",
        { className: "state-panel" },
        el("h2", null, "No matches on this page"),
        el("p", null, "The filter only searches events loaded on the current page. Clear the filter or browse other pages."),
        el(
          "button",
          {
            type: "button",
            className: "btn btn-secondary",
            onClick: () => {
              filterText = "";
              render();
            },
          },
          "Clear page filter"
        )
      );
    } else {
      const startNum = skip + 1;
      const endNum = skip + items.length;
      const hasPrev = skip > 0;
      const hasNext = skip + items.length < total;

      bodyNode = el(
        "div",
        null,
        el("div", { className: "events-grid" }, filtered.map((ev) => createEventCard(ev))),
        el(
          "div",
          { className: "pagination-bar" },
          el(
            "span",
            { className: "muted", style: "font-size: var(--text-sm);" },
            `Showing ${startNum}–${endNum} of ${total} events`
          ),
          el(
            "div",
            { className: "cluster" },
            el(
              "button",
              {
                type: "button",
                className: "btn btn-secondary btn-sm",
                disabled: !hasPrev,
                onClick: () => {
                  skip = Math.max(0, skip - limit);
                  loadPage(false);
                },
              },
              "Previous"
            ),
            el(
              "button",
              {
                type: "button",
                className: "btn btn-secondary btn-sm",
                disabled: !hasNext,
                onClick: () => {
                  skip += limit;
                  loadPage(false);
                },
              },
              "Next"
            )
          )
        )
      );
    }

    container.appendChild(el("div", { className: "container" }, header, toolbar, bodyNode));
  }

  loadPage(false);

  return () => {
    disposed = true;
  };
}
