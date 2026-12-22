import { describe, expect, it } from 'vitest';
import { internalPath, isSameOriginWrite } from './index';

const headers = (h: Record<string, string>) => (name: string) => h[name] ?? null;

describe('isSameOriginWrite', () => {
  it('allows our own pages', () => {
    expect(isSameOriginWrite(headers({ 'sec-fetch-site': 'same-origin', origin: 'https://pos.example', host: 'pos.example' }))).toBe(true);
  });
  it('allows non-browser callers that send neither header', () => {
    expect(isSameOriginWrite(headers({ host: 'pos.example' }))).toBe(true);
  });
  it('refuses cross-site and same-site (another subdomain) fetches', () => {
    expect(isSameOriginWrite(headers({ 'sec-fetch-site': 'cross-site', host: 'pos.example' }))).toBe(false);
    expect(isSameOriginWrite(headers({ 'sec-fetch-site': 'same-site', host: 'pos.example' }))).toBe(false);
  });
  it('refuses a foreign Origin when Sec-Fetch-Site is missing (older browsers)', () => {
    expect(isSameOriginWrite(headers({ origin: 'https://evil.example', host: 'pos.example' }))).toBe(false);
  });
  it('compares with the forwarded host behind a proxy', () => {
    expect(isSameOriginWrite(headers({ origin: 'https://pos.example', host: 'internal:3000', 'x-forwarded-host': 'pos.example' }))).toBe(true);
  });
  it('refuses Origin: null and malformed origins instead of throwing', () => {
    expect(isSameOriginWrite(headers({ origin: 'null', host: 'pos.example' }))).toBe(false);
    expect(isSameOriginWrite(headers({ origin: '::::', host: 'pos.example' }))).toBe(false);
  });
});

describe('internalPath', () => {
  it('keeps app paths', () => {
    expect(internalPath('/t/abc/payout')).toBe('/t/abc/payout');
    expect(internalPath('/t/abc?x=1#y')).toBe('/t/abc?x=1#y');
  });
  it('drops anything that could leave the app', () => {
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', 'evil', '/a\\b', '/a\nb', '', null, undefined]) {
      expect(internalPath(bad)).toBeNull();
    }
  });
});
