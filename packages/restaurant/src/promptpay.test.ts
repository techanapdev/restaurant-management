import { describe, expect, it } from 'vitest';
import { crc16, isPromptPayId, promptPayPayload } from './promptpay';

// Vectors from the promptpay-qr reference implementation (index.test.js).
describe('promptPayPayload', () => {
  it.each([
    ['0801234567', '00020101021129370016A000000677010111011300668012345675802TH530376463046197'],
    ['080-123-4567', '00020101021129370016A000000677010111011300668012345675802TH530376463046197'],
    ['1111111111111', '00020101021129370016A000000677010111021311111111111115802TH530376463047B5A'],
    ['0123456789012', '00020101021129370016A000000677010111021301234567890125802TH530376463040CBD'],
    ['012345678901234', '00020101021129390016A00000067701011103150123456789012345802TH530376463049781'],
  ])('static QR for %s', (id, expected) => {
    expect(promptPayPayload(id)).toBe(expected);
  });

  it('dynamic QR carries the amount', () => {
    expect(promptPayPayload('0000000000', 422)).toBe(
      '00020101021229370016A000000677010111011300660000000005802TH530376454044.226304E469',
    );
  });

  it('rejects ids that are not phone, national/tax or e-wallet ids', () => {
    expect(isPromptPayId('12345')).toBe(false);
    expect(() => promptPayPayload('12345', 100)).toThrow();
  });

  it('uses CRC-16/CCITT-FALSE', () => {
    expect(crc16('123456789')).toBe('29B1');
  });
});
