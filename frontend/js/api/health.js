import { request } from "./client.js";

export async function checkHealth({ signal } = {}) {
  const { status, data } = await request("/health", {
    method: "GET",
    skipAuth: true,
    rawHealth: true,
    trackRouteCancel: false,
    signal,
  });
  const details = {
    app: data?.app || "down",
    db: data?.db || "down",
    redis: data?.redis || "down",
  };
  const ok = status === 200 && details.app === "ok" && details.db === "ok" && details.redis === "ok";
  return {
    ok,
    statusCode: status,
    details,
  };
}
