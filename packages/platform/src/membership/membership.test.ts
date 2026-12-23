import { describe, expect, it } from 'vitest';
import { formatScanCode, memberScanCode, scanDigits } from './index';

describe('code shown at the counter', () => {
  it('reads typed digits, with or without spaces', () => {
    expect(scanDigits('1234 5678')).toBe('12345678');
    expect(scanDigits('๑๒๓๔๕๖๗๘')).toBe('12345678');
    expect(scanDigits('123456789')).toBe('12345678');
  });
  it('reads a scanner typing on a Thai keyboard layout', () => {
    expect(scanDigits('ๅ/-ภถุึคตจ'.slice(0, 8))).toBe('12345678');
    expect(scanDigits('ตจ')).toBe('90');
  });
  it('takes only a member QR from the camera', () => {
    expect(memberScanCode('01234567')).toBe('01234567');
    expect(memberScanCode('https://shop.example/q/12345678')).toBeNull();
    expect(memberScanCode('123456789')).toBeNull();
  });
  it('groups the digits', () => expect(formatScanCode('12345678')).toBe('1234 5678'));
});
