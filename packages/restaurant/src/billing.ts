import { roundSatang, sum, type Satang } from './money';

export type VatMode = 'none' | 'inclusive' | 'exclusive';

/** Per-branch bill policy (stored in branches.settings.billing). */
export interface BillPolicy {
  vatMode: VatMode;
  /** e.g. 0.07 */
  vatRate: number;
  /** e.g. 0.10; 0 when the shop has no service charge */
  serviceChargeRate: number;
}

export const DEFAULT_POLICY: BillPolicy = { vatMode: 'inclusive', vatRate: 0.07, serviceChargeRate: 0 };

export interface PricedLine {
  qty: number;
  unitPrice: Satang;
}

export interface BillTotals {
  subtotal: Satang;
  discount: Satang;
  serviceCharge: Satang;
  vat: Satang;
  total: Satang;
}

export const lineAmount = (l: PricedLine): Satang => roundSatang(l.qty * l.unitPrice);

/**
 * Thai restaurant convention: service charge on the discounted subtotal, VAT on
 * (net + service charge). With inclusive VAT the menu price already contains
 * VAT, so VAT is extracted from the total instead of added.
 */
export function computeBill(lines: readonly PricedLine[], policy: BillPolicy, discount: Satang = 0): BillTotals {
  const subtotal = sum(lines.map(lineAmount));
  if (discount < 0 || discount > subtotal) throw new Error('discount must be between 0 and the subtotal');
  const net = subtotal - discount;
  const serviceCharge = roundSatang(net * policy.serviceChargeRate);
  const beforeVat = net + serviceCharge;

  switch (policy.vatMode) {
    case 'none':
      return { subtotal, discount, serviceCharge, vat: 0, total: beforeVat };
    case 'inclusive':
      return {
        subtotal, discount, serviceCharge,
        vat: roundSatang((beforeVat * policy.vatRate) / (1 + policy.vatRate)),
        total: beforeVat,
      };
    case 'exclusive': {
      const vat = roundSatang(beforeVat * policy.vatRate);
      return { subtotal, discount, serviceCharge, vat, total: beforeVat + vat };
    }
  }
}
