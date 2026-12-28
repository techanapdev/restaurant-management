import { describe, expect, it } from 'vitest';
import { isSearchShortcut, normalize, searchRank, searchScore, searchShortcut } from './index';

const key = (k: string, mods: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) =>
  ({ key: k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods });

describe('normalize', () => {
  it('ignores case, spaces and Thai tone marks', () => {
    expect(normalize(' POS ')).toBe('pos');
    expect(normalize('ปิด รอบ')).toBe('ปิดรอบ');
    expect(normalize('ข้าวผัด')).toBe(normalize('ขาวผัด'));
    expect(normalize('ก๋วยเตี๋ยว')).toBe(normalize('กวยเตียว'));
  });
});

describe('searchRank', () => {
  const entries = [
    { title: 'ภาพรวมสาขา', context: 'อารีย์' },
    { title: 'ปิดรอบ', keywords: ['ปิดยอด', 'close day'], context: 'อารีย์' },
    { title: 'ผังโต๊ะ', keywords: ['เปิดโต๊ะ', 'floor'], context: 'อารีย์' },
    { title: 'เปิด POS', keywords: ['ขาย', 'pos'], context: 'สยาม' },
    { title: 'ข้าวผัดกะเพรา' },
  ];
  it('finds by title, then by other words', () => {
    expect(searchRank(entries, 'ปิดรอบ')[0]?.title).toBe('ปิดรอบ');
    expect(searchRank(entries, 'เปิดโต๊ะ')[0]?.title).toBe('ผังโต๊ะ');
    expect(searchRank(entries, 'floor').map((e) => e.title)).toEqual(['ผังโต๊ะ']);
  });
  it('puts a title match before a keyword match', () => {
    expect(searchRank(entries, 'pos').map((e) => e.title)).toEqual(['เปิด POS']);
    expect(searchRank(entries, 'เปิด')[0]?.title).toBe('เปิด POS');
  });
  it('needs every word, and can use the branch name', () => {
    expect(searchRank(entries, 'ปิดรอบ อารีย์').map((e) => e.title)).toEqual(['ปิดรอบ']);
    expect(searchRank(entries, 'ปิดรอบ สยาม')).toEqual([]);
  });
  it('forgives missing tone marks', () => expect(searchRank(entries, 'กะเพรา ขาว')[0]?.title).toBe('ข้าวผัดกะเพรา'));
  it('keeps everything for an empty query', () => expect(searchRank(entries, '  ')).toHaveLength(entries.length));
  it('matches nothing for nonsense', () => expect(searchScore(entries[0]!, 'zzz')).toBe(0));
});

describe('searchShortcut', () => {
  it('uses ⌘ on Apple devices and Ctrl elsewhere', () => {
    expect(searchShortcut('MacIntel')).toEqual({ modifier: 'meta', label: '⌘K' });
    expect(searchShortcut('macOS')).toEqual({ modifier: 'meta', label: '⌘K' });
    expect(searchShortcut('iPad').modifier).toBe('meta');
    expect(searchShortcut('Win32')).toEqual({ modifier: 'ctrl', label: 'Ctrl K' });
    expect(searchShortcut('Linux x86_64').modifier).toBe('ctrl');
    expect(searchShortcut(undefined).modifier).toBe('ctrl');
  });
  it('opens only on the right key for the system', () => {
    const mac = searchShortcut('MacIntel'), win = searchShortcut('Win32');
    expect(isSearchShortcut(key('k', { metaKey: true }), mac)).toBe(true);
    expect(isSearchShortcut(key('K', { metaKey: true }), mac)).toBe(true);
    expect(isSearchShortcut(key('k', { ctrlKey: true }), mac)).toBe(false);
    expect(isSearchShortcut(key('k', { ctrlKey: true }), win)).toBe(true);
    expect(isSearchShortcut(key('k', { metaKey: true }), win)).toBe(false);
    expect(isSearchShortcut(key('k', { ctrlKey: true, shiftKey: true }), win)).toBe(false);
    expect(isSearchShortcut(key('j', { ctrlKey: true }), win)).toBe(false);
  });
});
