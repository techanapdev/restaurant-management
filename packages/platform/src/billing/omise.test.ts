import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { chargeVerdict, failureMessage, isOmiseWebhook, isTestKeys, omiseUrl, paidState, type OmiseCharge } from './index';

const payment = { id: 'p1', amount: 149_000 };
const charge = (over: Partial<OmiseCharge> = {}): OmiseCharge => ({
  id: 'chrg_test_1', status: 'successful', amount: 149_000, currency: 'THB', livemode: false, metadata: { payment_id: 'p1' }, ...over,
});

describe('keys', () => {
  it('accepts a pair of test keys only', () => {
    expect(isTestKeys('pkey_test_abc', 'skey_test_abc')).toBe(true);
    expect(isTestKeys('pkey_abc', 'skey_abc')).toBe(false);
    expect(isTestKeys('pkey_test_abc', 'skey_abc')).toBe(false);
    expect(isTestKeys(undefined, undefined)).toBe(false);
  });
});

describe('charge verdict', () => {
  it('follows the status', () => {
    expect(chargeVerdict(charge(), payment).kind).toBe('successful');
    expect(chargeVerdict(charge({ status: 'pending' }), payment).kind).toBe('pending');
    expect(chargeVerdict(charge({ status: 'expired' }), payment).kind).toBe('expired');
    expect(chargeVerdict(charge({ status: 'failed', failure_code: 'insufficient_fund' }), payment)).toEqual({ kind: 'failed', code: 'insufficient_fund' });
    expect(chargeVerdict(charge({ status: 'something_new' }), payment).kind).toBe('pending');
  });
  it('refuses a charge that is not this payment', () => {
    for (const over of [{ amount: 100 }, { currency: 'USD' }, { metadata: { payment_id: 'p2' } }, { metadata: null }, { livemode: true }]) {
      expect(chargeVerdict(charge(over), payment).kind).toBe('mismatch');
    }
  });
});

describe('links from Omise', () => {
  it('stay on Omise', () => {
    expect(omiseUrl('https://pay.omise.co/payments/x/authorize')).toBeTruthy();
    expect(omiseUrl('https://omise.co.evil.example/x')).toBeNull();
    expect(omiseUrl('http://pay.omise.co/x')).toBeNull();
    expect(omiseUrl('javascript:alert(1)')).toBeNull();
    expect(omiseUrl('http://127.0.0.1:3398/qr', 'http://127.0.0.1:3398')).toBeTruthy();
  });
});

describe('webhook signature', () => {
  const secret = Buffer.from('a test webhook secret').toString('base64');
  const body = '{"key":"charge.complete"}';
  const now = 1_800_000_000;
  const sign = (b = body, t = String(now)) => createHmac('sha256', Buffer.from(secret, 'base64')).update(`${t}.${b}`).digest('hex');
  const check = (over = {}) => isOmiseWebhook({ secret, signature: sign(), timestamp: String(now), body, nowSeconds: now, ...over });

  it('accepts Omise, also while the secret is rotated', async () => {
    expect(await check()).toBe(true);
    expect(await check({ signature: `${'0'.repeat(64)},${sign()}` })).toBe(true);
  });
  it('refuses anything else', async () => {
    expect(await check({ body: `${body} ` })).toBe(false);
    expect(await check({ signature: null })).toBe(false);
    expect(await check({ signature: 'zz' })).toBe(false);
    expect(await check({ secret: '' })).toBe(false);
    expect(await check({ nowSeconds: now + 301 })).toBe(false);
  });
});

it('explains failures in plain Thai', () => {
  expect(failureMessage('insufficient_fund')).toContain('ไม่พอ');
  expect(failureMessage('never_seen')).toContain('ลองใหม่');
});

it('words a paid month coming to its end', () => {
  const end = '2027-01-10T00:00:00Z';
  const at = (iso: string) => paidState(end, Date.parse(iso));
  expect(paidState(null, 0)).toEqual({ kind: 'ok' });
  expect(at('2027-01-01T00:00:00Z')).toEqual({ kind: 'ok' });
  expect(at('2027-01-08T00:00:00Z')).toEqual({ kind: 'due_soon', daysLeft: 2 });
  expect(at('2027-01-10T00:00:00Z')).toEqual({ kind: 'grace', daysLeft: 7 });
  expect(at('2027-01-16T12:00:00Z')).toEqual({ kind: 'grace', daysLeft: 1 });
  expect(at('2027-01-17T00:00:00Z')).toEqual({ kind: 'locked' });
});
