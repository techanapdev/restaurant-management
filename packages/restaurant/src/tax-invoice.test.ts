import { describe, expect, it } from 'vitest';
import { displayWidth } from './ticket';
import { branchText, formatTaxInvoice, isValidThaiTaxId } from './tax-invoice';

describe('isValidThaiTaxId', () => {
  it('accepts ids with the right check digit', () => {
    expect(isValidThaiTaxId('1101700230708')).toBe(true);
    expect(isValidThaiTaxId('0105555123450')).toBe(true);
  });
  it('rejects a wrong check digit or format', () => {
    expect(isValidThaiTaxId('0105555123451')).toBe(false);
    expect(isValidThaiTaxId('010555512345')).toBe(false);
    expect(isValidThaiTaxId('01055551234x0')).toBe(false);
  });
});

describe('formatTaxInvoice', () => {
  const text = formatTaxInvoice({
    number: 'TI-SIAM-2612-00001',
    issuedAt: new Date('2026-12-22T05:00:00Z'),
    seller: { name: 'บริษัท ครัวบ้านสวน จำกัด', taxId: '0105555123450', branchCode: '00000', address: '99 ถนนพระราม 1 แขวงปทุมวัน เขตปทุมวัน กรุงเทพฯ 10330' },
    buyer: { name: 'บริษัท ลูกค้า จำกัด', taxId: '1101700230708', branchCode: '00002', address: '1 ถนนสุขุมวิท' },
    lines: [{ description: 'ข้าวกะเพราหมูกรอบ', qty: 2, amount: 15000 }],
    subtotal: 15000, discount: 0, serviceCharge: 0, vat: 981, total: 15000, vatMode: 'inclusive', vatRate: 0.07,
  });
  it('has both parties, the number and VAT shown separately', () => {
    expect(text).toContain('บริษัท ครัวบ้านสวน จำกัด');
    expect(text).toContain('เลขประจำตัวผู้เสียภาษี 1101700230708');
    expect(text).toContain('สาขาที่ 00002');
    expect(text).toContain('TI-SIAM-2612-00001');
    expect(text).toMatch(/\(ก่อน VAT\)\s+140\.19/);
    expect(text).toMatch(/ภาษีมูลค่าเพิ่ม 7%\s+9\.81/);
  });
  it('fits 80 mm paper', () => {
    for (const line of text.split('\n')) expect(displayWidth(line)).toBeLessThanOrEqual(48);
  });
  it('names the head office', () => expect(branchText('00000')).toBe('สำนักงานใหญ่'));
});
