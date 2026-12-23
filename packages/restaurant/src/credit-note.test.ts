import { describe, expect, it } from 'vitest';
import { creditRemaining, creditSplit, formatCreditNote } from './credit-note';
import { displayWidth } from './ticket';

// 214.00 with 14.00 VAT inside.
const invoice = { total: 21400, vat: 1400, credited: 0 };

describe('creditSplit', () => {
  it('credits the whole invoice with exactly its VAT', () => {
    expect(creditSplit(invoice, 21400)).toEqual({ value: 20000, vat: 1400 });
    expect(creditSplit({ total: 100, vat: 7, credited: 0 }, 100)).toEqual({ value: 93, vat: 7 });
  });
  // The same cases are in pgTAP 48.
  it('splits part of it', () => {
    expect(creditSplit(invoice, 5000)).toEqual({ value: 4673, vat: 327 });
    expect(creditSplit({ ...invoice, credited: 5000 }, 3333)).toEqual({ value: 3115, vat: 218 });
  });
  it('notes that add up to the invoice add up to its VAT', () => {
    const inv = { total: 10001, vat: 654 };
    let credited = 0;
    let vat = 0;
    for (const amount of [1, 3333, 3333, 3333, 1]) {
      const part = creditSplit({ ...inv, credited }, amount);
      expect(part.value + part.vat).toBe(amount);
      expect(part.vat).toBeGreaterThanOrEqual(0);
      credited += amount;
      vat += part.vat;
    }
    expect(credited).toBe(inv.total);
    expect(vat).toBe(inv.vat);
  });
  it('stays exact on large invoices', () => {
    expect(creditSplit({ total: 99_999_999_999, vat: 6_542_056_075, credited: 0 }, 99_999_999_999).vat).toBe(6_542_056_075);
  });
  it('never credits more than is left', () => {
    expect(creditRemaining({ ...invoice, credited: 21000 })).toBe(400);
    expect(() => creditSplit({ ...invoice, credited: 21000 }, 401)).toThrow();
    expect(() => creditSplit(invoice, 0)).toThrow();
    expect(() => creditSplit(invoice, 1.5)).toThrow();
  });
});

describe('formatCreditNote', () => {
  const party = { name: 'บริษัท ร้าน จำกัด', taxId: '0105555123450', branchCode: '00000', address: '1 ถนนสุขุมวิท กรุงเทพฯ' };
  const doc = {
    number: 'CN-SIAM-2612-00001', issuedAt: new Date('2026-12-23T05:00:00Z'), seller: party,
    buyer: { ...party, name: 'บริษัท ลูกค้า จำกัด', branchCode: '00002' },
    invoiceNumber: 'TI-SIAM-2612-00007', invoiceDate: new Date('2026-12-20T05:00:00Z'),
    originalValue: 20000, creditedBefore: 0, correctValue: 15327, difference: 4673, vat: 327, total: 5000,
    vatRate: 0.07, reason: 'คิดราคาเกิน', refundMethod: 'เงินสด',
  };
  it('refers to the invoice and shows original, correct, difference and VAT', () => {
    const text = formatCreditNote(doc);
    expect(text).toContain('ใบลดหนี้');
    expect(text).toContain('TI-SIAM-2612-00007');
    expect(text).toMatch(/มูลค่าตามใบกำกับเดิม\s+200\.00/);
    expect(text).toMatch(/มูลค่าที่ถูกต้อง\s+153\.27/);
    expect(text).toMatch(/ผลต่าง\s+46\.73/);
    expect(text).toMatch(/ภาษีมูลค่าเพิ่ม 7%\s+3\.27/);
    expect(text).toContain('เหตุผล: คิดราคาเกิน');
    expect(text).not.toContain('ก่อนหน้า');
  });
  it('shows earlier notes and fits both paper widths', () => {
    for (const width of [32, 48]) {
      const text = formatCreditNote({ ...doc, creditedBefore: 1000, correctValue: 14327 }, width);
      expect(text).toMatch(/ลดหนี้ไปแล้วก่อนหน้า\s+-10\.00/);
      for (const line of text.split('\n')) expect(displayWidth(line)).toBeLessThanOrEqual(width);
    }
  });
});
