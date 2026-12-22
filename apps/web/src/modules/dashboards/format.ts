import { baht, formatTHB } from "@rm/restaurant";

/** Postgres numeric(12,2) baht → display string. */
export const thb = (amount: number | string) => formatTHB(baht(Number(amount)));
export const num = (n: number) => new Intl.NumberFormat("th-TH").format(n);
