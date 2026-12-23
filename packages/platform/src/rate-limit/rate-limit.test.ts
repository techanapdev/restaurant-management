import { describe, expect, it } from 'vitest';
import { bearerToken, clientIp, emailKey, longestWait, qrChecks, qrTokenFromPath, RATE_LIMITS, tooManyMessage } from './index';

const headers = (h: Record<string, string>) => (name: string) => h[name] ?? null;

describe('clientIp', () => {
  it('takes the first x-forwarded-for entry', () =>
    expect(clientIp(headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1', 'x-real-ip': '10.0.0.2' }))).toBe('203.0.113.7'));
  it('falls back to x-real-ip', () => expect(clientIp(headers({ 'x-real-ip': ' 198.51.100.9 ' }))).toBe('198.51.100.9'));
  it('ignores an empty forwarded header', () =>
    expect(clientIp(headers({ 'x-forwarded-for': ' , 10.0.0.1', 'x-real-ip': '198.51.100.9' }))).toBe('198.51.100.9'));
  it('is "unknown" without headers', () => expect(clientIp(headers({}))).toBe('unknown'));
  it('normalises IPv6 case and caps length', () => {
    expect(clientIp(headers({ 'x-forwarded-for': '2001:DB8::1' }))).toBe('2001:db8::1');
    expect(clientIp(headers({ 'x-forwarded-for': 'x'.repeat(500) }))).toHaveLength(64);
  });
});

describe('keys', () => {
  it('counts one email however it is typed', () => expect(emailKey('  A@Shop.Test ')).toBe('a@shop.test'));
  it('reads a bearer token', () => {
    expect(bearerToken('Bearer abc.def')).toBe('abc.def');
    expect(bearerToken('bearer   xyz')).toBe('xyz');
    expect(bearerToken('Basic abc')).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });
});

describe('buckets', () => {
  it('stay within what rate_limit_hit accepts, else they would never count', () => {
    for (const [name, r] of Object.entries(RATE_LIMITS)) {
      expect(name).toMatch(/^[a-z_]{1,40}$/);
      expect(r.limit).toBeGreaterThan(0);
      expect(r.windowSeconds).toBeLessThanOrEqual(86400);
    }
  });
});

describe('waits', () => {
  it('uses the longest wait', () => expect(longestWait([0, 12, 3])).toBe(12));
  it('is 0 when nothing is limited', () => expect(longestWait([])).toBe(0));
  it('says seconds or minutes in Thai', () => {
    expect(tooManyMessage(12)).toContain('12 วินาที');
    expect(tooManyMessage(0)).toContain('1 วินาที');
    expect(tooManyMessage(90)).toContain('2 นาที');
  });
});

describe('limits', () => {
  it('match the agreed numbers', () => {
    expect(RATE_LIMITS.login_ip.limit).toBe(10);
    expect(RATE_LIMITS.login_email.limit).toBe(5);
    expect(RATE_LIMITS.pos_login_ip.limit).toBe(20);
    expect(RATE_LIMITS.qr_table.limit).toBe(90);
    expect(RATE_LIMITS.qr_ip.limit).toBe(600);
    expect(RATE_LIMITS.print_bridge.limit).toBe(120);
    expect(RATE_LIMITS.line_login_ip.limit).toBe(20);
    expect(RATE_LIMITS.lead_ip).toEqual({ limit: 5, windowSeconds: 3600 });
    expect(RATE_LIMITS.signup_ip).toEqual({ limit: 5, windowSeconds: 3600 });
    expect(RATE_LIMITS.booking_ip).toEqual({ limit: 10, windowSeconds: 3600 });
    expect(RATE_LIMITS.booking_phone).toEqual({ limit: 5, windowSeconds: 86400 });
    expect(RATE_LIMITS.booking_read_ip).toEqual({ limit: 120, windowSeconds: 60 });
    for (const b of Object.keys(RATE_LIMITS)) expect(b).toMatch(/^[a-z_]{1,40}$/); // what the database accepts
  });
});

describe('qr checks', () => {
  it('reads the table token from the path', () => {
    expect(qrTokenFromPath('/api/v1/qr/abc123/menu')).toBe('abc123');
    expect(qrTokenFromPath('/api/v1/qr/abc123')).toBe('abc123');
    expect(qrTokenFromPath('/api/v1/orders')).toBeNull();
  });
  it('counts per IP and table, with a per-IP backstop', () => {
    const a = qrChecks('1.2.3.4', '/api/v1/qr/t1/menu');
    const b = qrChecks('1.2.3.4', '/api/v1/qr/t2/orders');
    expect(a[0]).toEqual({ bucket: 'qr_table', key: '1.2.3.4|t1' });
    expect(b[0]!.key).not.toBe(a[0]!.key); // two tables on one Wi-Fi do not share a counter
    expect(a[1]).toEqual({ bucket: 'qr_ip', key: '1.2.3.4' });
    expect(b[1]!.key).toBe(a[1]!.key); // the backstop does
  });
});
