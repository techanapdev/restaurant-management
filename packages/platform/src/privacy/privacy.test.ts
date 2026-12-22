import { describe, expect, it } from 'vitest';
import { canSignUp, memberPrivacyNotice, PRIVACY_NOTICE_VERSION } from './index';

describe('memberPrivacyNotice', () => {
  it('names the shop and what is kept', () => {
    const n = memberPrivacyNotice({ name: 'ร้านข้าวมันไก่' });
    expect(n.version).toBe(PRIVACY_NOTICE_VERSION);
    expect(n.title).toContain('ร้านข้าวมันไก่');
    expect(n.summary.join(' ')).toMatch(/เบอร์โทร.*ชื่อ.*แต้ม/);
    expect(n.summary.join(' ')).toContain('ลบ');
  });

  it('shows the company name as the data controller when there is one', () => {
    const n = memberPrivacyNotice({ name: 'ข้าวมันไก่', legalName: 'บริษัท ไก่ดี จำกัด' });
    expect(n.sections[0]!.body[0]).toContain('บริษัท ไก่ดี จำกัด');
  });

  it('matches the version format the database accepts', () => {
    expect(PRIVACY_NOTICE_VERSION).toMatch(/^[A-Za-z0-9._-]{1,20}$/);
  });
});

describe('canSignUp', () => {
  it('needs consent to keep data; marketing is optional', () => {
    expect(canSignUp({ keepData: true, marketing: false })).toBe(true);
    expect(canSignUp({ keepData: false, marketing: true })).toBe(false);
  });
});
