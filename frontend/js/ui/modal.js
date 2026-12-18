import { clearEl, el } from "../utils/dom.js";
import { iconClose } from "../components/icons.js";

let activeController = null;

export function isModalOpen() {
  const dialog = document.getElementById("app-modal");
  return Boolean(dialog && dialog.open);
}

export function closeActiveModal(result = null) {
  if (activeController && !activeController.busy) {
    activeController.close(result);
    return true;
  }
  return false;
}

export function openModal({
  title,
  body,
  actions = [],
  dismissible = true,
  triggerEl = null,
  onClose = null,
}) {
  const dialog = document.getElementById("app-modal");
  if (!dialog) {
    throw new Error("Modal dialog element #app-modal not found.");
  }

  // Ensure no stacked modals: close any existing non-busy modal first
  if (dialog.open) {
    if (activeController) {
      activeController.forceClose();
    } else {
      dialog.close();
    }
  }

  const returnFocusTo =
    triggerEl instanceof HTMLElement
      ? triggerEl
      : document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

  let busy = false;
  let resolved = false;
  let resolvePromise;
  const resultPromise = new Promise((resolve) => {
    resolvePromise = resolve;
  });

  clearEl(dialog);

  const closeBtn = dismissible
    ? el(
        "button",
        {
          type: "button",
          className: "btn btn-ghost btn-icon",
          "aria-label": "Close dialog",
          onClick: () => controller.close(null),
        },
        iconClose(16)
      )
    : null;

  const header = el(
    "div",
    { className: "modal-header" },
    el("h2", { id: "app-modal-title" }, title),
    closeBtn
  );

  const bodyEl = el("div", { className: "modal-body" }, body);

  const actionButtons = [];
  const footer =
    actions.length > 0
      ? el(
          "div",
          { className: "modal-footer" },
          actions.map((action) => {
            const btn = el(
              "button",
              {
                type: action.type || "button",
                className: action.className || "btn btn-secondary",
                disabled: Boolean(action.disabled),
                onClick: (e) => {
                  if (busy) return;
                  if (action.onClick) {
                    action.onClick(e, controller);
                  } else if (action.closeOnClick !== false) {
                    controller.close(action.result ?? null);
                  }
                },
              },
              action.label
            );
            actionButtons.push(btn);
            return btn;
          })
        )
      : null;

  dialog.appendChild(header);
  dialog.appendChild(bodyEl);
  if (footer) dialog.appendChild(footer);

  const finishClose = (result) => {
    if (resolved) return;
    resolved = true;
    dialog.removeEventListener("cancel", handleCancel);
    dialog.removeEventListener("click", handleBackdropClick);
    dialog.removeEventListener("close", handleNativeClose);
    if (activeController === controller) {
      activeController = null;
    }
    if (onClose) {
      try {
        onClose(result);
      } catch (err) {
        console.error("Modal onClose error:", err);
      }
    }
    if (returnFocusTo && document.contains(returnFocusTo)) {
      returnFocusTo.focus();
    }
    resolvePromise(result);
  };

  const handleCancel = (event) => {
    if (busy || !dismissible) {
      event.preventDefault();
    }
  };

  const handleBackdropClick = (event) => {
    if (event.target === dialog && !busy && dismissible) {
      controller.close(null);
    }
  };

  const handleNativeClose = () => {
    finishClose(null);
  };

  dialog.addEventListener("cancel", handleCancel);
  dialog.addEventListener("click", handleBackdropClick);
  dialog.addEventListener("close", handleNativeClose);

  const controller = {
    dialog,
    bodyEl,
    footerEl: footer,
    get busy() {
      return busy;
    },
    setTitle(nextTitle) {
      const h2 = header.querySelector("h2");
      if (h2) h2.textContent = nextTitle;
    },
    setBody(nextBody) {
      clearEl(bodyEl);
      if (nextBody instanceof Node) {
        bodyEl.appendChild(nextBody);
      } else if (nextBody) {
        bodyEl.textContent = String(nextBody);
      }
    },
    setBusy(nextBusy) {
      busy = Boolean(nextBusy);
      if (closeBtn) closeBtn.disabled = busy;
      for (const btn of actionButtons) {
        btn.disabled = busy;
      }
      const submitBtns = dialog.querySelectorAll('button[type="submit"], [data-modal-disable]');
      for (const btn of submitBtns) {
        btn.disabled = busy;
      }
    },
    close(result = null) {
      if (busy) return;
      if (dialog.open) {
        dialog.close();
      }
      finishClose(result);
    },
    forceClose(result = null) {
      busy = false;
      if (dialog.open) {
        dialog.close();
      }
      finishClose(result);
    },
    result: resultPromise,
  };

  activeController = controller;
  dialog.showModal();

  // Move focus inside dialog cleanly
  const autofocusTarget =
    bodyEl.querySelector("[autofocus]") ||
    bodyEl.querySelector("input, select, textarea, button, a[href]") ||
    closeBtn ||
    actionButtons[0] ||
    dialog;
  if (autofocusTarget instanceof HTMLElement) {
    autofocusTarget.focus();
  }

  return controller;
}
