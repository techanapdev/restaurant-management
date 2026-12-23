import { describe, expect, it } from 'vitest';
import { botCommand, botEvents, helpText, isLineWebhook, reportMessage, topItemsText, unclosedText, type ReportBranch, type ReportData } from './reports';

const G = `C${'a'.repeat(32)}`;
const U = `U${'b'.repeat(32)}`;
const sign = async (secret: string, body: string) => {
  const e = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', e.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, e.encode(body)))));
};

describe('webhook', () => {
  it('accepts only the shop\'s own signature over the exact body', async () => {
    const body = '{"destination":"U1","events":[]}';
    const signature = await sign('s3cret', body);
    expect(await isLineWebhook({ secret: 's3cret', signature, body })).toBe(true);
    expect(await isLineWebhook({ secret: 's3cret', signature, body: `${body} ` })).toBe(false);
    expect(await isLineWebhook({ secret: 'other', signature, body })).toBe(false);
    expect(await isLineWebhook({ secret: 's3cret', signature: '***', body })).toBe(false);
    expect(await isLineWebhook({ secret: null, signature, body })).toBe(false);
    expect(await isLineWebhook({ secret: 's3cret', signature: null, body })).toBe(false);
  });

  it('reads texts, joins and leaves, and drops the rest', () => {
    const ev = (e: object) => ({ mode: 'active', replyToken: 'r', source: { type: 'group', groupId: G, userId: U }, ...e });
    const events = [
      ev({ type: 'message', message: { type: 'text', text: '@ร้าน ยอดวันนี้', mention: { mentionees: [{ index: 0, length: 5, isSelf: true }] } } }),
      ev({ type: 'message', message: { type: 'text', text: 'ยอดวันนี้' }, source: { type: 'user', userId: U } }),
      ev({ type: 'join' }), ev({ type: 'leave', replyToken: undefined }),
      ev({ type: 'message', message: { type: 'sticker' } }), ev({ type: 'message', mode: 'standby', message: { type: 'text', text: 'x' } }),
      ev({ type: 'join', source: { type: 'group', groupId: 'bad' } }), null,
    ];
    expect(botEvents(JSON.stringify({ events }))).toEqual([
      { kind: 'text', chat: 'group', lineId: G, replyToken: 'r', text: 'ยอดวันนี้', mentioned: true },
      { kind: 'text', chat: 'user', lineId: U, replyToken: 'r', text: 'ยอดวันนี้', mentioned: false },
      { kind: 'joined', lineId: G, replyToken: 'r' }, { kind: 'left', lineId: G },
    ]);
    expect(botEvents('nope')).toEqual([]);
    expect(botEvents('{}')).toEqual([]);
  });
});

it('understands commands and ignores ordinary talk', () => {
  expect(botCommand('เชื่อม abcd2345')).toEqual({ kind: 'link', code: 'ABCD2345' });
  expect(botCommand('ยอด วันนี้?')).toEqual({ kind: 'today' });
  expect(botCommand('สาขาไหนยังไม่ปิดยอด')).toEqual({ kind: 'unclosed' });
  expect(botCommand('วันนี้ยอดดีมากเลย')).toBeNull();
  expect(botCommand('constructor')).toBeNull();
});

const branch = (b: Partial<ReportBranch>): ReportBranch => ({
  name: 'สยาม', closed: true, focus: false, sales: 1200.5, bills: 4, discounts: 0, voids: 0, byMethod: { cash: 200.5, promptpay: 1000, card: 0 }, cashDifference: null, ...b });
const data = (...branches: ReportBranch[]): ReportData => ({ date: '2026-12-23', showSales: true, showCash: false, branches });
const words = (m: unknown) => JSON.stringify(m);

describe('report', () => {
  it('tells about the branch just closed and who has not closed', () => {
    const m = reportMessage({ shopName: 'ครัว' }, data(branch({ focus: true, cashDifference: -20 }), branch({ name: 'อโศก', closed: false, sales: 10 })));
    expect(m.altText).toBe('ปิดยอดแล้ว · สยาม ฿1,200.50 (23 ธ.ค. 69) ยังไม่ปิด 1 สาขา');
    expect(words(m)).toContain('ยังไม่ปิดยอด 1 สาขา: อโศก');
    expect(words(m)).toContain('ขาด ฿20.00');
    expect(words(m)).not.toContain('บัตร');
  });

  it('rounds up all branches, adding in satang', () => {
    const m = reportMessage({ shopName: 'ครัว' }, data(branch({ sales: 0.1 }), branch({ name: 'อโศก', sales: 0.2 })));
    expect(m.altText).toContain('สรุปยอดทุกสาขา ฿0.30');
    expect(words(m)).toContain('ปิดยอดครบทุกสาขาแล้ว');
    expect(words(m)).not.toContain('ขาด/เกิน');
  });

  it('says only who has closed when the chat may not see sales', () => {
    const hidden = { sales: null, bills: null, discounts: null, voids: null, byMethod: null };
    const closed = reportMessage({ shopName: 'ครัว' }, { ...data(branch({ ...hidden, focus: true }), branch({ ...hidden, name: 'อโศก', closed: false })), showSales: false });
    const all = reportMessage({ shopName: 'ครัว' }, { ...data(branch(hidden), branch({ ...hidden, name: 'อโศก' })), showSales: false });
    expect(closed.altText).toBe('ปิดยอดแล้ว · สยาม (23 ธ.ค. 69) ยังไม่ปิด 1 สาขา');
    expect(all.altText).toBe('สถานะปิดยอดทุกสาขา (23 ธ.ค. 69)');
    for (const m of [closed, all]) expect(words(m)).not.toMatch(/฿|จำนวนบิล|ยอดรับชำระ/);
    expect(helpText('status')).toBe('ถามได้เลย: ยังไม่ปิดยอด');
  });

  it('stays small for a big chain, and copes with no branches', () => {
    const many = Array.from({ length: 200 }, (_, i) => branch({ name: `สาขาที่ ${i}`, closed: false }));
    expect(new TextEncoder().encode(words(reportMessage({ shopName: 'ครัว' }, data(...many)))).length).toBeLessThan(25_000);
    expect(reportMessage({ shopName: 'ครัว' }, data()).altText).toContain('฿0.00');
  });

  it('answers in words', () => {
    expect(unclosedText(data(branch({}), branch({ name: 'อโศก', closed: false })))).toBe('วันนี้ยังไม่ปิดยอด 1 สาขา\n• อโศก');
    expect(unclosedText(data(branch({})))).toBe('วันนี้ปิดยอดครบทุกสาขาแล้ว');
    expect(topItemsText([{ name: 'ข้าวมันไก่', qty: 12 }])).toBe('เมนูขายดีวันนี้\n1. ข้าวมันไก่ (12)');
    expect(topItemsText([])).toBe('วันนี้ยังไม่มีรายการขาย');
  });
});
