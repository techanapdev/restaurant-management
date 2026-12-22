// Brand-level loyalty: points belong to the tenant (brand) and work at every branch.

export interface EarnRule {
  /** Baht spent per point, e.g. 25 => 1 point per 25 baht. */
  bahtPerPoint: number;
  /** Earn on the total after discounts, before or after VAT. */
  basis: 'net' | 'total';
}

/** Points earned for a bill, in whole points (floor). `amount` is satang. */
export const pointsFor = (amountSatang: number, rule: EarnRule): number =>
  rule.bahtPerPoint > 0 ? Math.floor(amountSatang / 100 / rule.bahtPerPoint) : 0;
