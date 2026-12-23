import { describe, expect, it } from 'vitest';
import { claimUrl, liffSdkHost, couponMessage, flexImageUrl, inviteMessage, postMessage, lineApiBase, pushOutcome, referralFromQuery } from './index';

const LIFF = '1234567890-AbCdEfGh';
const shop = { shopName: 'ครัวทดสอบ', logoUrl: 'https://cdn.example/logo.png', color: '#15803d' };

/** Every node in a Flex message, depth first. */
const nodes = (v: unknown): Array<Record<string, unknown>> =>
  Array.isArray(v) ? v.flatMap(nodes)
    : v && typeof v === 'object' ? [v as Record<string, unknown>, ...Object.values(v).flatMap(nodes)] : [];

describe('invitation link', () => {
  it('carries the referral code', () => {
    expect(claimUrl(LIFF, 'REFABC234')).toBe('https://liff.line.me/1234567890-AbCdEfGh?ref=REFABC234');
    expect(() => claimUrl('nope', 'REFABC234')).toThrow();
    expect(() => claimUrl(LIFF, 'SAVE50&x=1')).toThrow();
  });
  it('is read back from both of LINE\'s redirects', () => {
    expect(referralFromQuery('?ref=refabc234')).toBe('REFABC234');
    expect(referralFromQuery(`?liff.state=${encodeURIComponent('?ref=REFABC234')}`)).toBe('REFABC234');
    expect(referralFromQuery(`?liff.state=${encodeURIComponent('/x?ref=REFABC234#top')}&liff.referrer=a`)).toBe('REFABC234');
    expect(referralFromQuery('?ref=%3Cscript%3E')).toBeNull();
    expect(referralFromQuery('')).toBeNull();
  });
});

describe('invite card', () => {
  const m = inviteMessage(shop, { liffId: LIFF, code: 'REFABC234', offer: 'ลด ฿50', notes: ['ขั้นต่ำ ฿200'] });
  it('has the logo, the discount and a claim button', () => {
    const all = nodes(m.contents);
    expect(all.some((n) => n.type === 'image' && n.url === shop.logoUrl)).toBe(true);
    expect(all.some((n) => n.type === 'text' && n.text === 'ลด ฿50')).toBe(true);
    expect(all.find((n) => n.type === 'button')?.action).toEqual({ type: 'uri', label: 'รับส่วนลด', uri: claimUrl(LIFF, 'REFABC234') });
    expect(m.altText).toContain('ครัวทดสอบ');
  });
  it('uses only URI actions, as shared cards must', () => {
    expect(nodes(m).filter((n) => n.action).map((n) => (n.action as { type: string }).type)).toEqual(['uri']);
  });
  it('leaves out a logo LINE cannot show, and a colour that is not one', () => {
    const plain = nodes(inviteMessage({ ...shop, logoUrl: 'http://x/logo.png', color: 'red' }, { liffId: LIFF, code: 'REFABC234', offer: 'x', notes: [] }));
    expect(plain.some((n) => n.type === 'image')).toBe(false);
    expect(plain.find((n) => n.type === 'button')?.color).toBe('#a3231c');
    expect(flexImageUrl('https://x/logo.webp')).toBeNull();
    expect(flexImageUrl('https://x/logo.JPG')).toBe('https://x/logo.JPG');
  });
  it('never sends an empty text, which LINE refuses', () => {
    const texts = nodes(inviteMessage({ shopName: ' ' }, { liffId: LIFF, code: 'REFABC234', offer: 'ลด', notes: ['', 'a'] })).filter((n) => n.type === 'text');
    expect(texts.every((n) => String(n.text).trim() !== '')).toBe(true);
  });
});

describe('coupon card', () => {
  it('shows the code, and a button only when there is a member page', () => {
    const coupon = { name: 'คูปองวันเกิด', code: 'CABC2345', offer: 'ลด 10%', notes: [] };
    expect(nodes(couponMessage(shop, { ...coupon, liffId: LIFF })).some((n) => n.type === 'button')).toBe(true);
    const without = nodes(couponMessage(shop, coupon));
    expect(without.some((n) => n.type === 'button')).toBe(false);
    expect(without.some((n) => n.text === 'CABC2345')).toBe(true);
  });
});

describe('push outcome', () => {
  it('counts an already accepted retry as sent', () => {
    expect(pushOutcome(200).kind).toBe('sent');
    expect(pushOutcome(409).kind).toBe('sent');
  });
  it('stops on a bad token or a used-up quota, but only retries when busy', () => {
    expect(pushOutcome(401)).toEqual({ kind: 'stop', reason: 'token' });
    expect(pushOutcome(429, 'You have reached your monthly limit.')).toEqual({ kind: 'stop', reason: 'quota' });
    expect(pushOutcome(429, 'The API rate limit has been exceeded. Try again later.').kind).toBe('retry');
    expect(pushOutcome(503).kind).toBe('retry');
    expect(pushOutcome(null).kind).toBe('retry');
    expect(pushOutcome(400)).toEqual({ kind: 'failed', error: 'http_400' });
  });
});

describe('API address', () => {
  it('can only be replaced by a stand-in on this machine', () => {
    expect(lineApiBase(undefined)).toBe('https://api.line.me');
    expect(lineApiBase('http://127.0.0.1:3399/x')).toBe('http://127.0.0.1:3399');
    expect(lineApiBase('https://evil.example')).toBe('https://api.line.me');
    expect(lineApiBase('http://localhost.evil.example')).toBe('https://api.line.me');
    expect(lineApiBase('junk')).toBe('https://api.line.me');
  });
});

describe('postMessage', () => {
  const post = { kind: 'menu' as const, title: 'ชาไทยปั่น', body: 'หวานน้อยได้' };
  it('opens the member page and says how to stop', () => {
    const m = JSON.stringify(postMessage({ shopName: 'ร้าน' }, { ...post, liffId: '1234567890-AbCdEfGh' }));
    expect(m).toContain('https://liff.line.me/1234567890-AbCdEfGh');
    expect(m).toContain('ปิดได้ในหน้าสมาชิก');
  });
  it('has no button without a LIFF page, and still says how to stop', () => {
    const m = postMessage({ shopName: 'ร้าน' }, { ...post, body: null });
    expect(m.contents).not.toHaveProperty('footer');
    expect(JSON.stringify(m)).toContain('แจ้งร้าน');
  });
});

describe('SDK address', () => {
  it('is LINE unless the stand-in runs on this machine', () => {
    expect(liffSdkHost(undefined)).toBe('https://static.line-scdn.net');
    expect(liffSdkHost('http://127.0.0.1:3399')).toBe('http://127.0.0.1:3399');
    expect(liffSdkHost('https://evil.example')).toBe('https://static.line-scdn.net');
  });
});
