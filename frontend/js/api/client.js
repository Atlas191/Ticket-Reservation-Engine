import { CONFIG } from "../config.js";

export class ApiError extends Error {
  constructor(status, message, { fieldErrors = {}, retryAfter = null, isAborted = false, isNetworkError = false } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.message = message;
    this.fieldErrors = fieldErrors;
    this.retryAfter = retryAfter;
    this.isAborted = isAborted;
    this.isNetworkError = isNetworkError;
  }
}

const hooks = {
  getToken: () => null,
  onUnauthorized: () => {},
  onReachable: () => {},
  onUnreachable: () => {},
  onServerError: () => {},
};

export function configureApiClient(handlers) {
  Object.assign(hooks, handlers);
}

const activeControllers = new Set();

export function cancelInFlightRequests() {
  for (const controller of activeControllers) {
    controller.abort(new DOMException("Route changed", "RouteAbortError"));
  }
  activeControllers.clear();
}

function parseValidationDetails(detailArray) {
  const fieldErrors = {};
  const messages = [];
  for (const item of detailArray) {
    const msg = item?.msg || "Invalid value";
    const loc = Array.isArray(item?.loc) ? item.loc : [];
    const fieldName = loc.length > 0 ? String(loc[loc.length - 1]) : null;
    if (fieldName && fieldName !== "body" && fieldName !== "query" && fieldName !== "path") {
      const normalized = fieldName === "username" ? "email" : fieldName;
      if (!fieldErrors[normalized]) {
        fieldErrors[normalized] = msg;
      }
    }
    messages.push(msg);
  }
  return {
    fieldErrors,
    summary: messages[0] || "Please check the highlighted fields.",
  };
}

function combineSignals(externalSignal, timeoutMs, trackForRouteCancel) {
  const controller = new AbortController();
  let timedOut = false;

  if (trackForRouteCancel) {
    activeControllers.add(controller);
  }

  const onExternalAbort = () => {
    controller.abort(externalSignal.reason || new DOMException("Aborted", "AbortError"));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException("Request timed out", "TimeoutError"));
  }, timeoutMs);

  const cleanup = () => {
    clearTimeout(timerId);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
    if (trackForRouteCancel) {
      activeControllers.delete(controller);
    }
  };

  return { controller, cleanup, isTimedOut: () => timedOut };
}

export async function request(path, options = {}) {
  const {
    method = "GET",
    body = undefined,
    form = undefined,
    skipAuth = false,
    isLogin = false,
    rawHealth = false,
    signal: externalSignal = null,
    trackRouteCancel = method === "GET" && !rawHealth,
    timeoutMs = CONFIG.REQUEST_TIMEOUT_MS,
  } = options;

  const url = `${CONFIG.API_BASE_URL}${path}`;
  const headers = {};

  if (!skipAuth) {
    const token = hooks.getToken();
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
  }

  let fetchBody;
  if (form instanceof URLSearchParams) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    fetchBody = form.toString();
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    fetchBody = JSON.stringify(body);
  }

  const { controller, cleanup, isTimedOut } = combineSignals(externalSignal, timeoutMs, trackRouteCancel);

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: fetchBody,
      credentials: "omit",
      signal: controller.signal,
    });
  } catch (err) {
    cleanup();
    const isRouteOrCallerAbort =
      !isTimedOut() &&
      (err?.name === "AbortError" ||
        controller.signal.reason?.name === "RouteAbortError" ||
        externalSignal?.aborted);

    if (isRouteOrCallerAbort) {
      throw new ApiError(0, "Request cancelled", { isAborted: true });
    }

    const msg = isTimedOut()
      ? "The server took too long to respond."
      : "Cannot reach the backend server.";
    if (!rawHealth) {
      hooks.onUnreachable(msg);
    }
    throw new ApiError(0, msg, { isNetworkError: true });
  }

  cleanup();

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      if (!rawHealth) {
        hooks.onServerError("Received an invalid response from the server.");
      }
      throw new ApiError(response.status, "Received an invalid response from the server.");
    }
  }

  if (rawHealth) {
    return { status: response.status, data };
  }

  if (response.ok) {
    hooks.onReachable();
    return data;
  }

  const status = response.status;
  const detail = data?.detail;

  if (status === 401) {
    if (isLogin) {
      throw new ApiError(401, "Incorrect email or password");
    }
    const msg = typeof detail === "string" ? detail : "Your session expired, please sign in again";
    hooks.onUnauthorized(msg);
    throw new ApiError(401, msg);
  }

  if (status === 403) {
    throw new ApiError(403, "You do not have permission");
  }

  if (status === 422 && Array.isArray(detail)) {
    const parsed = parseValidationDetails(detail);
    throw new ApiError(422, parsed.summary, { fieldErrors: parsed.fieldErrors });
  }

  if (status === 429) {
    const headerVal = response.headers.get("Retry-After");
    const parsedWait = headerVal ? Number.parseInt(headerVal, 10) : NaN;
    const retryAfter = Number.isFinite(parsedWait) && parsedWait > 0 ? parsedWait : 60;
    const msg = typeof detail === "string" ? detail : "Too many hold requests, slow down";
    throw new ApiError(429, msg, { retryAfter });
  }

  if (status >= 500) {
    const msg = "Something went wrong on our side";
    hooks.onServerError(msg);
    throw new ApiError(status, msg);
  }

  const fallbackMsg = typeof detail === "string" ? detail : `Request failed (${status})`;
  throw new ApiError(status, fallbackMsg);
}
