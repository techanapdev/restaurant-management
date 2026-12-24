import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isResendWebhook } from '../email';
import { API_KEY, decodeCursor, encodeCursor, isPublicAddress, localReceiver, newApiKey, newWebhookSecret, webhookHeaders, webhookUrlProblem } from './index';

describe('webhookHeaders', () => {
  it('signs as Standard Webhooks says', async () => {
    const secret = newWebhookSecret();
    const headers = await webhookHeaders({ secret, id: 'a', timestamp: 1000, body: '{"ก":1}' });
    const want = createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update('a.1000.{"ก":1}').digest('base64');
    expect(headers).toEqual({ 'webhook-id': 'a', 'webhook-timestamp': '1000', 'webhook-signature': `v1,${want}` });
    // The other direction, which we receive from Resend, uses the same scheme.
    expect(await isResendWebhook({ secret, id: 'a', timestamp: '1000', signature: headers['webhook-signature']!, body: '{"ก":1}', nowSeconds: 1001 })).toBe(true);
  });
});

describe('isPublicAddress', () => {
  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111', '2404:6800:4001::1'])('%s is', (ip) => expect(isPublicAddress(ip)).toBe(true));
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255',
    '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '64:ff9b::7f00:1', '2002:7f00:1::', '2001:db8::1', 'localhost', ''])('%s is not', (ip) => expect(isPublicAddress(ip)).toBe(false));
});

describe('webhookUrlProblem', () => {
  it('takes a public https address', () => expect(webhookUrlProblem('https://api.partner.co.th/hooks?shop=1')).toBeNull());
  it.each(['http://a.com', 'https://a.com:8443', 'https://u:p@a.com', 'https://127.0.0.1/x', 'https://2130706433/', 'https://[::1]/', 'https://localhost', 'https://db.internal', 'https://a.local.', 'ftp://a.com', 'x', 'https://a.com/#x'])(
    'refuses %s', (url) => expect(webhookUrlProblem(url)).not.toBeNull());
});

it('keys have one shape and are never the same', () => {
  expect(newApiKey()).toMatch(API_KEY);
  expect(newApiKey()).not.toBe(newApiKey());
});

it('cursors come back, and anything else is refused', () => {
  const c = { at: '2026-12-10T05:00:00.123456+00:00', id: '0f8fad5b-d9cb-469f-a165-70867728950e' };
  expect(decodeCursor(encodeCursor(c))).toEqual(c);
  for (const bad of ['', 'x', Buffer.from('now()|1').toString('base64url'), Buffer.from('2026-12-10|x').toString('base64url')]) expect(decodeCursor(bad)).toBeNull();
});

it('the test receiver can only be this machine', () => {
  expect(localReceiver('http://127.0.0.1:3398/x')).toBe('http://127.0.0.1:3398');
  for (const bad of [undefined, '', 'https://evil.example', 'http://localhost.evil.example', 'http://10.0.0.1']) expect(localReceiver(bad)).toBeNull();
});
