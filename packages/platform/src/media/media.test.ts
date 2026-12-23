import { describe, expect, it } from 'vitest';
import { checkPickedImage, fitWithin, imagePath, initials } from './index';

describe('media', () => {
  it('fits the longest side and never upscales', () => {
    expect(fitWithin(4000, 3000, 1200)).toEqual({ width: 1200, height: 900 });
    expect(fitWithin(3000, 4000, 1200)).toEqual({ width: 900, height: 1200 });
    expect(fitWithin(800, 600, 1200)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(5000, 2, 512)).toEqual({ width: 512, height: 1 });
  });
  it('checks picked files', () => {
    expect(checkPickedImage({ type: 'image/jpeg', size: 4_000_000 }).ok).toBe(true);
    expect(checkPickedImage({ type: 'image/heic', size: 4_000_000 }).ok).toBe(true);
    expect(checkPickedImage({ type: 'image/gif', size: 10 }).ok).toBe(false);
    expect(checkPickedImage({ type: 'image/png', size: 30_000_000 }).ok).toBe(false);
    expect(checkPickedImage({ type: 'image/png', size: 0 }).ok).toBe(false);
  });
  it('builds paths inside the owner folder', () => {
    expect(imagePath('menu', { tenantId: 't', itemId: 'm' }, 'x')).toBe('t/m/x.webp');
    expect(imagePath('logo', { tenantId: 't' }, 'x')).toBe('t/logo/x.png');
    expect(imagePath('avatar', { userId: 'u' }, 'x')).toBe('u/x.webp');
    expect(() => imagePath('menu', { tenantId: 't' }, 'x')).toThrow();
    expect(imagePath('floor', { tenantId: 't' }, 'x')).toBe('t/floor-assets/x.webp');
    expect(() => imagePath('floor', {}, 'x')).toThrow();
    expect(imagePath('cover', { tenantId: 't' }, 'x')).toBe('t/cover/x.webp');
    expect(imagePath('promotion', { tenantId: 't' }, 'x')).toBe('t/promotions/x.jpg');
    expect(() => imagePath('cover', {}, 'x')).toThrow();
  });
  it('makes initials', () => {
    expect(initials('สมชาย ใจดี')).toBe('สจ'); // leading vowels (เ แ โ ใ ไ) are skipped
    expect(initials('คุณเจ้าของ')).toBe('จ้');
    expect(initials('ไก่')).toBe('ก่');
    expect(initials('คุณต้น')).toBe('ต้');
    expect(initials('น้องมิว')).toBe('มิ');
    expect(initials('พี่ต้อม')).toBe('ต้');
    expect(initials('พิมพ์')).toBe('พิ');
    expect(initials('คุณ นิดา')).toBe('นิ'); // the vowel belongs to the grapheme
    expect(initials('คุณ')).toBe('คุ');
    expect(initials('Mr. John Smith')).toBe('JS');
    expect(initials('manager')).toBe('MA');
    expect(initials('  ')).toBe('?');
    expect(initials(null)).toBe('?');
  });
});
