import { CONFIG } from "./config.js";
import { cancelInFlightRequests, configureApiClient } from "./api/client.js";
import { fetchCurrentUser } from "./api/auth.js";
import { checkHealth } from "./api/health.js";
import {
  clearAuth,
  getState,
  hideBanner,
  isAuthenticated,
  restoreAuthFromStorage,
  setAuthUserEmail,
  setExpiryHandler,
  setHealth,
  showBanner,
} from "./state/store.js";
import { clearAllCaches } from "./state/cache.js";
import {
  navigate,
  registerRoute,
  renderCurrentRoute,
  setBeforeNavigate,
  setNotFoundHandler,
  startRouter,
} from "./router/router.js";
import { closeActiveModal, isModalOpen } from "./ui/modal.js";
import { mountGlobalBanner } from "./ui/banner.js";
import { showToast } from "./ui/toast.js";
import { mountHeaderAndFooter } from "./components/header.js";
import { openAuthModal } from "./components/authModal.js";
import { renderLandingPage } from "./pages/landing.js";
import { renderEventsPage } from "./pages/events.js";
import { renderEventDetailPage } from "./pages/eventDetail.js";
import { renderBookingsPage } from "./pages/bookings.js";
import { renderAdminPage } from "./pages/admin.js";
import { renderNotFoundPage } from "./pages/notFound.js";

const mainEl = document.getElementById("main-content");
let authModalOpen = false;

function handleOpenAuth({ mode = "login", notice = "", triggerEl = null, nextRoute = null, onSuccess = null } = {}) {
  if (authModalOpen && isModalOpen()) return;
  authModalOpen = true;
  const modal = openAuthModal({
    initialMode: mode,
    notice,
    triggerEl,
    onSuccess: () => {
      authModalOpen = false;
      if (onSuccess) {
        onSuccess();
      } else if (nextRoute) {
        navigate(nextRoute);
      } else {
        renderCurrentRoute();
      }
    },
  });
  modal.result.finally(() => {
    authModalOpen = false;
  });
}

function handleUnauthorized(noticeMsg = "Your session expired, please sign in again") {
  clearAuth();
  clearAllCaches();
  handleOpenAuth({
    mode: "login",
    notice: noticeMsg,
    onSuccess: () => renderCurrentRoute(),
  });
}

function handleLogout() {
  clearAuth();
  clearAllCaches();
  showToast("Signed out.", { variant: "info" });
  navigate("/");
}

async function pollHealth() {
  try {
    const res = await checkHealth();
    if (res.ok) {
      setHealth({ status: "ok", details: res.details });
      if (getState().banner.visible) {
        hideBanner();
      }
    } else {
      setHealth({ status: "degraded", details: res.details });
      showBanner({
        variant: "warning",
        message: `Backend degraded (db: ${res.details.db}, redis: ${res.details.redis}).`,
        retryFn: () => {
          pollHealth();
          renderCurrentRoute();
        },
      });
    }
  } catch {
    setHealth({
      status: "unreachable",
      details: { app: "down", db: "down", redis: "down" },
    });
    showBanner({
      variant: "error",
      message: "Backend is unreachable. Make sure the API server is running.",
      retryFn: () => {
        pollHealth();
        renderCurrentRoute();
      },
    });
  }
}

configureApiClient({
  getToken: () => getState().auth.token,
  onUnauthorized: (detail) => handleUnauthorized(detail || "Your session expired, please sign in again"),
  onReachable: () => {
    if (getState().health.status === "unreachable") {
      pollHealth();
    } else if (getState().banner.visible) {
      hideBanner();
    }
  },
  onUnreachable: (msg) => {
    setHealth({
      status: "unreachable",
      details: { app: "down", db: "down", redis: "down" },
    });
    showBanner({
      variant: "error",
      message: msg || "Backend is unreachable.",
      retryFn: () => {
        pollHealth();
        renderCurrentRoute();
      },
    });
  },
  onServerError: (msg) => {
    showBanner({
      variant: "error",
      message: msg || "Something went wrong on our side.",
      retryFn: () => {
        hideBanner();
        renderCurrentRoute();
      },
    });
  },
});

setExpiryHandler(() => {
  clearAllCaches();
  handleUnauthorized("Your session expired, please sign in again");
});

const restored = restoreAuthFromStorage();
if (restored && isAuthenticated()) {
  fetchCurrentUser()
    .then((me) => {
      if (me?.email) setAuthUserEmail(me.email);
    })
    .catch(() => {
      // 401 handled by configureApiClient; network errors handled by banner
    });
}

mountHeaderAndFooter({
  onOpenAuth: handleOpenAuth,
  onLogout: handleLogout,
});

mountGlobalBanner(() => {
  pollHealth();
  renderCurrentRoute();
});

setBeforeNavigate(() => {
  cancelInFlightRequests();
  closeActiveModal();
});

registerRoute("/", () =>
  renderLandingPage(mainEl, {
    onOpenAuth: handleOpenAuth,
  })
);

registerRoute("/events", () =>
  renderEventsPage(mainEl, {
    onRequireAuth: (opts) =>
      handleOpenAuth({
        mode: "login",
        notice: opts?.notice || "",
        triggerEl: opts?.triggerEl || null,
        onSuccess: opts?.onSuccess,
      }),
  })
);

registerRoute(/^\/events\/(?<id>[^/]+)$/, (params) =>
  renderEventDetailPage(mainEl, {
    eventId: params.id,
    onRequireAuth: (opts) =>
      handleOpenAuth({
        mode: "login",
        triggerEl: opts?.triggerEl || null,
        onSuccess: opts?.onSuccess,
      }),
  })
);

registerRoute("/bookings", () =>
  renderBookingsPage(mainEl, {
    onRequireAuth: (opts) =>
      handleOpenAuth({
        mode: "login",
        triggerEl: opts?.triggerEl || null,
        onSuccess: opts?.onSuccess,
      }),
  })
);

registerRoute("/admin", () =>
  renderAdminPage(mainEl, {
    onRequireAuth: (opts) =>
      handleOpenAuth({
        mode: "login",
        triggerEl: opts?.triggerEl || null,
        onSuccess: opts?.onSuccess,
      }),
  })
);

setNotFoundHandler(({ path }) => renderNotFoundPage(mainEl, { path }));

pollHealth();
setInterval(() => {
  if (document.visibilityState === "visible") {
    pollHealth();
  }
}, CONFIG.HEALTH_POLL_MS);

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    pollHealth();
  }
});

startRouter();
