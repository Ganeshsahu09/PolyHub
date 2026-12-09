import { formatINR } from "./formatINR";

export function decimalToInteger(value, places) {
  const input = String(value).trim();
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(input)) return null;
  const [whole, fraction = ""] = input.split(".");
  if (fraction.length > places) return null;
  const number = Number((whole || "0") + fraction.padEnd(places, "0"));
  return Number.isSafeInteger(number) ? number : null;
}

export function formatPaise(paise) {
  return Number.isSafeInteger(paise) ? formatINR(paise / 100) : "Unavailable";
}
