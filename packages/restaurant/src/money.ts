/** Integer satang (1 baht = 100 satang). Never use floating baht for money. */
export type Satang = number & { readonly __brand?: 'satang' };

export const baht = (amount: number): Satang => Math.round(amount * 100);
export const toBaht = (s: Satang): number => s / 100;

export function assertSatang(s: number, label = 'amount'): asserts s is Satang {
  if (!Number.isSafeInteger(s)) throw new Error(`${label} must be integer satang, got ${s}`);
}

/** Round half away from zero to the nearest satang. */
export const roundSatang = (x: number): Satang => Math.sign(x) * Math.round(Math.abs(x));

export const sum = (xs: readonly Satang[]): Satang => xs.reduce((a, b) => a + b, 0);

export function formatTHB(s: Satang): string {
  return new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' }).format(toBaht(s));
}
