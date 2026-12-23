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

/** Digits in the code a member shows at the counter (public.member_scan_codes). */
export const SCAN_CODE_LENGTH = 8;
const THAI_KEYS = 'จๅ/-ภถุึคต'; // what 0-9 type on a Thai (Kedmanee) keyboard
const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';

/**
 * The digits in what was typed or scanned. A USB or Bluetooth scanner types like a
 * keyboard, so with the computer set to Thai its digits arrive as Thai characters.
 */
export function scanDigits(text: string): string {
  return [...text].map((ch) => {
    const at = Math.max(THAI_KEYS.indexOf(ch), THAI_DIGITS.indexOf(ch));
    return at >= 0 ? String(at) : /\d/.test(ch) ? ch : '';
  }).join('').slice(0, SCAN_CODE_LENGTH);
}

/** The code in a QR the camera read, or null when it is some other QR. */
export const memberScanCode = (qrText: string): string | null => (new RegExp(`^\\d{${SCAN_CODE_LENGTH}}$`).test(qrText) ? qrText : null);

/** "12345678" → "1234 5678", easier to read out. */
export const formatScanCode = (code: string) => code.replace(/(\d{4})(?=\d)/g, '$1 ');
