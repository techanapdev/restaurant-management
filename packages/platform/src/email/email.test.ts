import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { confirmEmail, fromHeader, isEmailAddress, isResendWebhook, postEmail, resendOutcome, stopFromEvent, unsubscribeHeaders } from './index';

const shop = { name: 'ครัว <b>บ้าน</b> & สวน', legalName: 'บริษัท ดี จำกัด', color: '#123456' };

describe('emails', () => {
  it('a post shows its text escaped, the stop link in both forms, and who sent it', () => {
    const m = postEmail(shop, { kind: 'news', title: 'หยุด\r\nBcc: x', body: '<script>1</script>\nบรรทัดสอง', liffId: '1234567890-AbCdEfGh' }, { stop: 'https://x.test/email/stop/t' });
    expect(m.html).not.toContain('<script>');
    expect(m.html).not.toContain('<b>');
    expect(m.html).toContain('<br>บรรทัดสอง');
    expect(m.html).toContain('href="https://x.test/email/stop/t"');
    expect(m.text).toContain('https://x.test/email/stop/t');
    expect(m.text).toContain('บริษัท ดี จำกัด');
    expect(m.html).toContain('https://liff.line.me/1234567890-AbCdEfGh');
    expect(m.subject).not.toMatch(/[\r\n]/);
    expect(m.html).toContain('#123456');
  });
  it('is the same every time, so a retry is the same request', () => {
    const post = { kind: 'menu' as const, title: 'ก', body: null };
    expect(postEmail(shop, post, { stop: 'https://x.test/s' })).toEqual(postEmail(shop, post, { stop: 'https://x.test/s' }));
  });
  it('ignores a colour or LIFF id that is not one', () => {
    const m = postEmail({ name: 'ก', color: 'red;"' }, { kind: 'perk', title: 'ก', liffId: 'x"onclick' }, { stop: 'https://x.test/s' });
    expect(m.html).not.toMatch(/red;|onclick|liff\.line/);
  });
  it('the confirmation carries the link and no news', () => {
    const m = confirmEmail(shop, { confirm: 'https://x.test/email/confirm/t', stop: 'https://x.test/email/stop/t' });
    expect(m.html).toContain('https://x.test/email/confirm/t');
    expect(m.text).toContain('24 ชั่วโมง');
  });
  it('a shop name cannot add a header or another sender', () => {
    expect(fromHeader('ร้าน" <evil@x.test>\r\nBcc: a', 'news@x.test')).toBe('"ร้าน evil@x.test Bcc: a" <news@x.test>');
    expect(isEmailAddress('news@mail.x.test')).toBe(true);
    expect(isEmailAddress('"a" <news@x.test>')).toBe(false);
  });
  it('has the one-click headers', () => {
    expect(unsubscribeHeaders('https://x.test/u')).toEqual({ 'List-Unsubscribe': '<https://x.test/u>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
  });
});

describe('resendOutcome', () => {
  it.each([
    [200, '', { kind: 'sent' }],
    [409, 'invalid_idempotent_request', { kind: 'sent' }],
    [409, 'concurrent_idempotent_requests', { kind: 'unknown' }],
    [null, '', { kind: 'unknown' }],
    [500, 'internal_server_error', { kind: 'unknown' }],
    [429, 'rate_limit_exceeded', { kind: 'slow' }],
    [429, 'daily_quota_exceeded', { kind: 'stop', reason: 'quota' }],
    [429, 'monthly_quota_exceeded', { kind: 'stop', reason: 'quota' }],
    [401, 'validation_error', { kind: 'stop', reason: 'setup' }],
    [403, 'validation_error', { kind: 'stop', reason: 'setup' }],
    [422, 'validation_error', { kind: 'failed', error: 'validation_error' }],
    [422, 'bad a@b.test', { kind: 'failed', error: 'http_422' }],
  ] as const)('%s %s', (status, name, want) => expect(resendOutcome(status, name)).toEqual(want));
});

describe('isResendWebhook', () => {
  // Made here, not a real secret.
  const secret = `whsec_${Buffer.from('a test secret of some length').toString('base64')}`;
  const body = '{"type":"email.bounced"}';
  const sign = (id: string, t: string, b: string) => `v1,${createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${id}.${t}.${b}`).digest('base64')}`;
  const good = { secret, id: 'msg_1', timestamp: '1000', signature: sign('msg_1', '1000', body), body, nowSeconds: 1010 };
  it('takes a good one, also beside another signature', async () => {
    expect(await isResendWebhook(good)).toBe(true);
    expect(await isResendWebhook({ ...good, signature: `v1,${'A'.repeat(43)}= ${good.signature}` })).toBe(true);
  });
  it('matches the example Svix publishes', async () => {
    // The secret is from their docs, in two parts so that secret scanners don't take it for a live one.
    expect(await isResendWebhook({
      secret: `whsec_${'plJ3nmyCDGBKInavdOK15jsl'}`, id: 'msg_loFOjxBNrRLzqYUf', timestamp: '1731705121', nowSeconds: 1731705121,
      body: '{"event_type":"ping","data":{"success":true}}', signature: 'v1,rAvfW3dJ/X/qxhsaXPOyyCGmRKsaKWcsNccKXlIktD0=',
    })).toBe(true);
  });
  it('refuses changes, old ones, and no secret', async () => {
    expect(await isResendWebhook({ ...good, body: body + ' ' })).toBe(false);
    expect(await isResendWebhook({ ...good, id: 'msg_2' })).toBe(false);
    expect(await isResendWebhook({ ...good, nowSeconds: 1000 + 301 })).toBe(false);
    expect(await isResendWebhook({ ...good, secret: '' })).toBe(false);
    expect(await isResendWebhook({ ...good, secret: 'whsec_' })).toBe(false);
    expect(await isResendWebhook({ ...good, signature: null })).toBe(false);
  });
});

describe('stopFromEvent', () => {
  const send = '11111111-1111-4111-8111-111111111111';
  it('stops for good bounces, suppressed addresses and complaints', () => {
    expect(stopFromEvent({ type: 'email.bounced', data: { to: ['a@x.test'], bounce: { type: 'Permanent' }, tags: { send } } })).toEqual({ reason: 'bounce', addresses: ['a@x.test'], sendId: send });
    expect(stopFromEvent({ type: 'email.complained', data: { to: ['a@x.test'], tags: { send: 'x' } } })).toEqual({ reason: 'complaint', addresses: ['a@x.test'], sendId: null });
    expect(stopFromEvent({ type: 'email.suppressed', data: { to: ['a@x.test'] } })?.reason).toBe('bounce');
  });
  it('not for a full mailbox, other events or nonsense', () => {
    expect(stopFromEvent({ type: 'email.bounced', data: { to: ['a@x.test'], bounce: { type: 'Transient' } } })).toBeNull();
    expect(stopFromEvent({ type: 'email.delivered', data: { to: ['a@x.test'] } })).toBeNull();
    expect(stopFromEvent(null)).toBeNull();
    expect(stopFromEvent({ type: 'email.complained', data: { to: 'a@x.test' } })).toBeNull();
  });
});
