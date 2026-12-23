/** Number inputs keep text; empty means "none". */
export const textOf = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
export const amountOf = (s: string) => (s.trim() === "" ? null : Number(s));
