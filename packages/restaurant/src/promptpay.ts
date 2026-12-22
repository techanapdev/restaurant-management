import { toBaht, type Satang } from './money';

/*
 * Thai PromptPay QR payload (EMVCo merchant-presented mode, Bank of Thailand
 * template). The customer's banking app scans it and pays the shop directly;
 * nothing goes through us. Field order and formatting follow the widely used
 * promptpay-qr reference implementation, whose test vectors are in our tests.
 */

const AID_PROMPTPAY = 'A000000677010111';

const tlv = (id: string, value: string) => id + String(value.length).padStart(2, '0') + value;

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF), as 4 upper-case hex digits. */
export function crc16(data: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(data)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Is this a usable PromptPay id: phone (10 digits from 0), national/tax id (13) or e-wallet (15)? */
export function isPromptPayId(id: string): boolean {
  const d = id.replace(/\D/g, '');
  return d.length === 13 || d.length === 15 || /^0\d{9}$/.test(d) || /^66\d{9}$/.test(d);
}

/**
 * Payload for a PromptPay QR. With an amount the QR is single-purpose
 * ("dynamic"): the app fills in the exact bill total.
 */
export function promptPayPayload(id: string, amount?: Satang): string {
  const digits = id.replace(/\D/g, '');
  if (!isPromptPayId(digits)) throw new Error('invalid PromptPay id');
  const target =
    digits.length >= 15 ? tlv('03', digits)
    : digits.length >= 13 ? tlv('02', digits)
    : tlv('01', digits.replace(/^0/, '66').padStart(13, '0'));

  const body = [
    tlv('00', '01'),
    tlv('01', amount ? '12' : '11'),
    tlv('29', tlv('00', AID_PROMPTPAY) + target),
    tlv('58', 'TH'),
    tlv('53', '764'),
    amount ? tlv('54', toBaht(amount).toFixed(2)) : '',
  ].join('') + '6304';
  return body + crc16(body);
}
