import { describe, expect, it } from 'vitest';
import { buildErrorEvent, parseSentryDsn, scrubPath, scrubText, sentryEnvelope, summarize } from './index';

const base = { eventId: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b', now: new Date('2026-12-22T03:00:00Z') };

describe('scrubText', () => {
  it('removes emails and Thai phone numbers', () => {
    expect(scrubText('no user somchai.j@example.co.th found')).toBe('no user [email] found');
    expect(scrubText('call 081-234-5678 or 0812345678 or +66 81 234 5678')).toBe('call [phone] or [phone] or [phone]');
    expect(scrubText('ร้าน 02-123-4567')).toBe('ร้าน [phone]');
  });
  it('removes tokens, keys and secrets', () => {
    expect(scrubText('Authorization: Bearer abc.def-123')).not.toContain('abc.def');
    expect(scrubText('jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl here')).toBe('jwt [jwt] here');
    expect(scrubText('key sb_secret_AbC123xyz')).toBe('key [key]');
    expect(scrubText('password=hunter2 pin: 1234, token="x y"')).toBe('password=[redacted] pin: [redacted], token=[redacted]');
    expect(scrubText(`secret ${'a'.repeat(48)}`)).toBe('secret [secret]');
    expect(scrubText('card 4111 1111 1111 1111')).toBe('card [number]');
  });
  it('keeps useful text: ids, codes, short numbers', () => {
    const msg = 'bill 0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b not found (PT404) after 3 tries';
    expect(scrubText(msg)).toBe(msg);
  });
  it('caps the length', () => {
    expect(scrubText('x'.repeat(10) + ' ' + 'y '.repeat(600)).length).toBe(500);
  });
});

describe('scrubPath', () => {
  it('drops the query string and secret link tokens', () => {
    expect(scrubPath('/q/9f8e7d6c-1111-2222-3333-444455556666?table=3')).toBe('/q/[token]');
    expect(scrubPath('/invite/9f8e7d6c-1111-2222-3333-444455556666')).toBe('/invite/[token]');
    expect(scrubPath('/api/v1/members?phone=0812345678#x')).toBe('/api/v1/members');
    expect(scrubPath('/t/abc/b/def/pos')).toBe('/t/abc/b/def/pos');
  });
});

describe('buildErrorEvent', () => {
  it('keeps only allowlisted fields, scrubbed', () => {
    const error = Object.assign(new Error('insert failed for a@b.co phone 0812345678'), {
      digest: '12345',
      headers: { cookie: 'sb-access-token=secret' },
      body: { name: 'สมชาย', phone: '0812345678' },
    });
    const event = buildErrorEvent({
      ...base,
      error,
      source: 'server',
      requestId: 'req-1',
      method: 'post',
      path: '/q/abc?x=1',
      environment: 'production',
    });
    expect(event).toMatchObject({
      level: 'error',
      source: 'server',
      name: 'Error',
      message: 'insert failed for [email] phone [phone]',
      digest: '12345',
      requestId: 'req-1',
      method: 'POST',
      route: '/q/[token]',
      environment: 'production',
      timestamp: '2026-12-22T03:00:00.000Z',
    });
    const json = JSON.stringify(event);
    expect(json).not.toContain('cookie');
    expect(json).not.toContain('สมชาย');
    expect(json).not.toContain('0812345678');
    expect(json).not.toContain('a@b.co');
  });
  it('prefers the route pattern over the real path', () => {
    const event = buildErrorEvent({ ...base, error: 'boom', source: 'server', path: '/q/secret', routePath: '/q/[token]' });
    expect(event.route).toBe('/q/[token]');
    expect(event.message).toBe('boom');
  });
  it('handles non-Error values', () => {
    expect(buildErrorEvent({ ...base, error: { code: '42P01', message: 'relation x', details: 'Key (phone)=(0812345678)' }, source: 'api' })).toMatchObject({ message: 'relation x', code: '42P01' });
    expect(JSON.stringify(buildErrorEvent({ ...base, error: { code: '42P01', details: '0812345678' }, source: 'api' }))).not.toContain('081');
    expect(buildErrorEvent({ ...base, error: null, source: 'client' }).message).toBe('Unknown error');
  });
  it('scrubs and trims the stack, without the message line', () => {
    const error = new Error('first line has a@b.co');
    error.stack = ['Error: first line has a@b.co', ...Array.from({ length: 30 }, (_, i) => `    at fn${i} (/app/x.js:${i}:1)`)].join('\n');
    const event = buildErrorEvent({ ...base, error, source: 'server' });
    expect(event.stack?.split('\n')).toHaveLength(15);
    expect(event.stack).not.toContain('a@b.co');
    expect(event.stack?.startsWith('at fn0')).toBe(true);
  });
});

describe('sentry without the SDK', () => {
  it('parses DSNs', () => {
    expect(parseSentryDsn('https://pubkey@o123.ingest.sentry.io/4567')).toEqual({
      url: 'https://o123.ingest.sentry.io/api/4567/envelope/',
      publicKey: 'pubkey',
      dsn: 'https://pubkey@o123.ingest.sentry.io/4567',
    });
    expect(parseSentryDsn('https://k@self.host/sentry/12')?.url).toBe('https://self.host/sentry/api/12/envelope/');
    expect(parseSentryDsn('not a url')).toBeNull();
    expect(parseSentryDsn('https://o1.ingest.sentry.io/12')).toBeNull();
    expect(parseSentryDsn('https://k@o1.ingest.sentry.io/abc')).toBeNull();
  });
  it('builds a one-event envelope from the scrubbed event only', () => {
    const event = buildErrorEvent({ ...base, error: new Error('x for a@b.co'), source: 'api', requestId: 'r1', path: '/api/v1/bills' });
    const [header, item, payload] = sentryEnvelope(event, 'https://k@h/1').split('\n').map((l) => JSON.parse(l));
    expect(header).toMatchObject({ event_id: '0190a1b2c3d47e5f8a9b0c1d2e3f4a5b', dsn: 'https://k@h/1' });
    expect(item).toEqual({ type: 'event' });
    expect(payload.exception.values[0]).toMatchObject({ type: 'Error', value: 'x for [email]' });
    expect(payload.tags).toMatchObject({ source: 'api', request_id: 'r1' });
    expect(payload.transaction).toBe('/api/v1/bills');
    expect(payload.user).toBeUndefined();
    expect(payload.request).toBeUndefined();
  });
  it('summarizes for chat webhooks', () => {
    const event = buildErrorEvent({ ...base, error: new Error('boom'), source: 'api', requestId: 'r1', method: 'GET', path: '/api/v1/x', environment: 'production' });
    expect(summarize(event)).toBe('[production] api error at GET /api/v1/x: Error: boom (ref r1)');
  });
});
