import { formatINR } from "./formatINR";

const dates = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });
export const adminDate = (value) => value ? dates.format(new Date(value)) : "—";
export const label = (value) => value?.toLowerCase().replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase()) || "—";
export const paise = (amount) => formatINR(amount == null ? null : amount / 100);
