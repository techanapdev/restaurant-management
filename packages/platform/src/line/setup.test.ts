import { describe, expect, it } from 'vitest';
import {
  addFriendUrl, canTakeWebhooks, liffBelongsTo, lineReadiness, lineSetupChecks, lineWebhookUrl,
  readBotInfo, readWebhookEndpoint, readWebhookTest, type SetupInput,
} from './index';

const TENANT = '11111111-1111-4111-8111-111111111111';
const HOOK = lineWebhookUrl('https://demo.vercel.app/', TENANT);
const done: SetupInput = {
  channelId: '1234567890',
  liffId: '1234567890-AbCdEfGh',
  tokenSet: true,
  secretSet: true,
  bot: { kind: 'ok', value: { name: 'ครัวบ้านสวน', basicId: '@abc1234', pictureUrl: null } },
  webhook: { kind: 'ok', value: { url: HOOK, active: true } },
  expectedWebhook: HOOK,
};
const status = (input: SetupInput) => Object.fromEntries(lineSetupChecks(input).map((c) => [c.key, c.status]));

describe('LINE setup links', () => {
  it('builds the webhook address without a double slash', () => {
    expect(HOOK).toBe(`https://demo.vercel.app/api/v1/webhooks/line/${TENANT}`);
  });
  it('opens add friend only for a real basic id', () => {
    expect(addFriendUrl('@abc1234')).toBe('https://line.me/R/ti/p/%40abc1234');
    expect(addFriendUrl('abc')).toBeNull();
    expect(addFriendUrl('@a/../../evil')).toBeNull();
    expect(addFriendUrl(null)).toBeNull();
  });
  it('knows a LIFF app by its channel prefix', () => {
    expect(liffBelongsTo('1234567890-AbCdEfGh', '1234567890')).toBe(true);
    expect(liffBelongsTo('1234567891-AbCdEfGh', '1234567890')).toBe(false);
  });
  it('takes webhooks only on public https', () => {
    expect(canTakeWebhooks('https://demo.vercel.app/x')).toBe(true);
    expect(canTakeWebhooks('http://demo.vercel.app/x')).toBe(false);
    expect(canTakeWebhooks('https://localhost:3000/x')).toBe(false);
    expect(canTakeWebhooks('junk')).toBe(false);
  });
});

describe("reading LINE's answers", () => {
  it('keeps the name, a basic id and only a LINE picture', () => {
    expect(readBotInfo({ displayName: ' ร้าน ', basicId: '@abc1234', pictureUrl: 'https://profile.line-scdn.net/0h' }))
      .toEqual({ name: 'ร้าน', basicId: '@abc1234', pictureUrl: 'https://profile.line-scdn.net/0h' });
    expect(readBotInfo({ displayName: 'ร้าน', basicId: 'javascript:x', pictureUrl: 'https://evil.example/a.png' }))
      .toEqual({ name: 'ร้าน', basicId: null, pictureUrl: null });
    expect(readBotInfo({})).toBeNull();
    expect(readBotInfo(null)).toBeNull();
  });
  it('reads the webhook on file', () => {
    expect(readWebhookEndpoint({ endpoint: HOOK, active: true })).toEqual({ url: HOOK, active: true });
    expect(readWebhookEndpoint({ endpoint: '', active: 'yes' })).toEqual({ url: null, active: false });
  });
  it("tells a wrong secret from a wrong address", () => {
    expect(readWebhookTest({ success: true, statusCode: 200 })).toEqual({ ok: true });
    expect(readWebhookTest({ success: false, statusCode: 401 })).toEqual({ ok: false, why: 'secret' });
    expect(readWebhookTest({ success: false, statusCode: 404 })).toEqual({ ok: false, why: 'not_found' });
    expect(readWebhookTest({ success: false, statusCode: 0, reason: 'COULD_NOT_CONNECT' })).toEqual({ ok: false, why: 'unreachable' });
    expect(readWebhookTest({ success: false, statusCode: 500 })).toEqual({ ok: false, why: 'other' });
  });
});

describe('lineSetupChecks', () => {
  it('is all ok when everything is in place', () => {
    const checks = lineSetupChecks(done);
    expect(checks.every((c) => c.status === 'ok' && c.fix === null)).toBe(true);
    expect(checks.find((c) => c.key === 'token')?.title).toContain('ครัวบ้านสวน');
    expect(lineReadiness(checks)).toEqual({ members: true, messages: true, bot: true });
  });

  it('lists every step for a shop that has nothing yet', () => {
    const s = status({ ...done, channelId: null, liffId: null, tokenSet: false, secretSet: false, bot: null, webhook: null });
    expect(s).toEqual({ login: 'todo', liff: 'todo', token: 'todo', secret: 'todo' });
  });

  it('catches a LIFF app from another channel', () => {
    expect(status({ ...done, liffId: '9999999999-AbCdEfGh' }).liff).toBe('problem');
  });

  it('says when LINE refuses the token, and asks nothing more of LINE', () => {
    const s = status({ ...done, bot: { kind: 'refused' }, webhook: null });
    expect(s.token).toBe('problem');
    expect(s.webhook_url).toBeUndefined();
  });

  it('offers to set a missing or wrong webhook, and asks for Use webhook', () => {
    expect(status({ ...done, webhook: { kind: 'ok', value: { url: null, active: false } } })).toMatchObject({ webhook_url: 'todo', webhook_on: 'todo' });
    expect(status({ ...done, webhook: { kind: 'ok', value: { url: 'https://old.example/hook', active: true } } }).webhook_url).toBe('todo');
    expect(status({ ...done, webhook: { kind: 'ok', value: { url: `${HOOK}/`, active: true } } }).webhook_url).toBe('ok');
  });

  it('will not point LINE at a local site', () => {
    const local = lineWebhookUrl('http://localhost:3000', TENANT);
    const checks = lineSetupChecks({ ...done, expectedWebhook: local, webhook: { kind: 'ok', value: { url: local, active: true } } });
    expect(checks.find((c) => c.key === 'webhook_url')?.status).toBe('problem');
    expect(lineReadiness(checks).bot).toBe(false);
  });

  it('keeps the member page ready while messaging is not', () => {
    const r = lineReadiness(lineSetupChecks({ ...done, tokenSet: false, bot: null, webhook: null }));
    expect(r).toEqual({ members: true, messages: false, bot: false });
  });
});
