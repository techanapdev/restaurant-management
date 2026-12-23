import { describe, expect, it } from 'vitest';
import { lineLink, phoneNumber } from './index';

describe('lineLink', () => {
  it('turns an official account or personal ID into a chat link', () => {
    expect(lineLink(' @Baan-Suan ')).toBe('https://line.me/R/ti/p/%40baan-suan');
    expect(lineLink('somchai.k')).toBe('https://line.me/ti/p/~somchai.k');
  });
  it('keeps LINE links and refuses other addresses', () => {
    expect(lineLink('https://lin.ee/abc123')).toBe('https://lin.ee/abc123');
    for (const bad of ['http://line.me/x', 'https://line.me.evil.test/x', 'javascript:alert(1)', 'https://example.com/', '']) {
      expect(lineLink(bad)).toBeNull();
    }
  });
});

describe('phoneNumber', () => {
  it('drops spaces and dashes', () => expect(phoneNumber('081-234 5678')).toBe('0812345678'));
  it('refuses what is not a number', () => {
    expect(phoneNumber('1234')).toBeNull();
    expect(phoneNumber('08123x5678')).toBeNull();
  });
});
