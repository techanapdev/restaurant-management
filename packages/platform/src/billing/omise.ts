// Omise (Opn Payments) rules: reading charges and checking webhooks. Pure: no I/O.
// Docs: https://docs.omise.co/charges-api, https://docs.omise.co/api-webhooks

/** Only test keys are accepted until the shop's live account is approved (docs/omise-setup.md). */
export const isTestKeys = (publicKey: string | undefined, secretKey: string | undefined): boolean =>
  /^pkey_test_\w+$/.test(publicKey ?? '') && /^skey_test_\w+$/.test(secretKey ?? '');

export interface OmiseCharge {
  id: string;
  status: string;
  /** Satang. */
  amount: number;
  currency: string;
  livemode: boolean;
  failure_code?: string | null;
  authorize_uri?: string | null;
  metadata?: Record<string, unknown> | null;
  source?: { scannable_code?: { image?: { download_uri?: string } } | null } | null;
}

export type ChargeVerdict =
  | { kind: 'pending' }
  | { kind: 'successful' }
  | { kind: 'failed'; code: string }
  | { kind: 'expired' }
  /** Not a charge we made for this payment: change nothing. */
  | { kind: 'mismatch' };

/** What a charge, read back from Omise, means for the payment it should belong to. */
export function chargeVerdict(charge: OmiseCharge, payment: { id: string; amount: number }): ChargeVerdict {
  if (charge.livemode || charge.metadata?.payment_id !== payment.id || charge.currency?.toUpperCase() !== 'THB' || charge.amount !== payment.amount) {
    return { kind: 'mismatch' };
  }
  if (charge.status === 'successful') return { kind: 'successful' };
  if (charge.status === 'expired') return { kind: 'expired' };
  if (charge.status === 'failed' || charge.status === 'reversed') return { kind: 'failed', code: charge.failure_code || charge.status };
  return { kind: 'pending' };
}

/** Where the bank's 3-D Secure page or the QR image is; null unless it is on Omise (or a local stand-in). */
export function omiseUrl(url: string | null | undefined, localBase?: string): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (localBase && u.origin === localBase) return u.href;
    return u.protocol === 'https:' && (u.hostname === 'omise.co' || u.hostname.endsWith('.omise.co')) ? u.href : null;
  } catch {
    return null;
  }
}

const FAILURES: Record<string, string> = {
  insufficient_fund: 'วงเงินหรือยอดเงินไม่พอ',
  insufficient_balance: 'ยอดเงินไม่พอ',
  stolen_or_lost_card: 'บัตรนี้ใช้ไม่ได้ ติดต่อธนาคารเจ้าของบัตร',
  expired_card: 'บัตรหมดอายุ',
  payment_rejected: 'ธนาคารปฏิเสธรายการ ลองบัตรอื่นหรือ PromptPay',
  failed_fraud_check: 'รายการไม่ผ่านการตรวจสอบ ลองบัตรอื่นหรือ PromptPay',
  invalid_account_number: 'หมายเลขบัตรไม่ถูกต้อง',
  payment_cancelled: 'ยกเลิกการชำระแล้ว',
};
export const failureMessage = (code: string | null | undefined) => FAILURES[code ?? ''] ?? 'ชำระไม่สำเร็จ ลองใหม่อีกครั้ง';

const WEBHOOK_WINDOW_SECONDS = 300;

/**
 * Whether Omise sent this webhook: HMAC-SHA256 of "<timestamp>.<raw body>" with the
 * Base64 webhook secret. The header holds two signatures while the secret is rotated.
 */
export async function isOmiseWebhook(input: {
  secret: string;
  signature: string | null;
  timestamp: string | null;
  body: string;
  nowSeconds: number;
}): Promise<boolean> {
  const { secret, signature, timestamp, body, nowSeconds } = input;
  if (!secret || !signature || !timestamp || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > WEBHOOK_WINDOW_SECONDS) return false;
  let key: CryptoKey;
  try {
    const raw = Uint8Array.from(atob(secret), (c) => c.charCodeAt(0));
    key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  } catch {
    return false;
  }
  const signed = new TextEncoder().encode(`${timestamp}.${body}`);
  for (const hex of signature.split(',').map((s) => s.trim())) {
    if (!/^[0-9a-f]{64}$/i.test(hex)) continue;
    const mac = Uint8Array.from(hex.match(/../g)!, (h) => parseInt(h, 16));
    // subtle.verify compares in constant time.
    if (await crypto.subtle.verify('HMAC', key, mac, signed)) return true;
  }
  return false;
}
