import { CONFIG } from "../config.js";

const moneyFormatter = new Intl.NumberFormat(CONFIG.LOCALE, {
  style: "currency",
  currency: CONFIG.CURRENCY,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export function formatMoney(value) {
  const num = typeof value === "number" ? value : Number(String(value ?? "0"));
  if (!Number.isFinite(num)) {
    return moneyFormatter.format(0);
  }
  return moneyFormatter.format(num);
}

export function parseDecimal(value) {
  const num = typeof value === "number" ? value : Number(String(value ?? "0"));
  return Number.isFinite(num) ? num : 0;
}

export function formatDateTime(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return String(isoString);
  return dateTimeFormatter.format(date);
}

export function formatCountdown(msRemaining) {
  const totalSeconds = Math.max(0, Math.floor(msRemaining / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function parseSeatLabel(label) {
  const str = String(label || "").trim();
  const match = /^([A-Za-z]+)(\d+)$/.exec(str);
  if (!match) {
    return { row: "Other", num: 0, raw: str };
  }
  return {
    row: match[1].toUpperCase(),
    num: Number.parseInt(match[2], 10),
    raw: str,
  };
}

export function toLocalDateTimeInputValue(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join("-") + "T" + [pad(date.getHours()), pad(date.getMinutes())].join(":");
}
