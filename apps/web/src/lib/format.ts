import { baht, formatTHB } from "@rm/restaurant";

/** numeric(12,2) baht from the API/DB → "฿1,234.00". */
export const thb = (amount: number | string) => formatTHB(baht(Number(amount)));
export const num = (n: number) => new Intl.NumberFormat("th-TH").format(n);
export const time = (iso: string | Date) =>
  new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
/** Whole minutes since a timestamp. */
export const minutesSince = (iso: string, now = Date.now()) => Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
/** "22 ธ.ค. 2569" in shop time. */
export const date = (iso: string | Date) =>
  new Date(iso).toLocaleDateString("th-TH", { dateStyle: "medium", timeZone: "Asia/Bangkok" });
