/** "1,250.5": up to 3 decimals, none that are not needed. */
export const amount = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 3 }).format(n);
/** What may be typed into an amount box. */
export const typed = (s: string) => s.replace(/[^\d.]/g, "");
/** The number in the box, or null when there is none. */
export const parsed = (s: string): number | null => (s.trim() === "" || !Number.isFinite(Number(s)) ? null : Number(s));
