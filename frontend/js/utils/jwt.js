export function decodeJwtPayload(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    const payload = JSON.parse(json);
    if (!payload || typeof payload !== "object") return null;
    return {
      sub: payload.sub ? String(payload.sub) : null,
      role: payload.role === "admin" ? "admin" : "user",
      exp: typeof payload.exp === "number" ? payload.exp : null,
    };
  } catch {
    return null;
  }
}

export function isTokenExpired(payload, skewMs = 0) {
  if (!payload || typeof payload.exp !== "number") return true;
  return Date.now() >= payload.exp * 1000 - skewMs;
}
