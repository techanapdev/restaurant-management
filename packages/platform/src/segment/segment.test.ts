import { describe, expect, it } from 'vitest';
import { describeSegment, isEveryone, monthNow, segmentFromParams, segmentQuery } from './index';

describe('member segments', () => {
  it('survives a round trip through a link', () => {
    const s = { birthMonth: 12, gender: 'female' as const, awayFor: 60 };
    expect(segmentFromParams(new URLSearchParams(segmentQuery(s)))).toEqual(s);
  });
  it('leaves out what it does not understand', () => {
    expect(segmentFromParams(new URLSearchParams('birthMonth=13&gender=x&cameWithin=-1&awayFor=1e3'))).toEqual({});
  });
  it('knows everyone from a group', () => {
    expect(isEveryone({})).toBe(true);
    expect(isEveryone({ gender: undefined })).toBe(true);
    expect(isEveryone({ cameWithin: 30 })).toBe(false);
  });
  it('says who is in it', () => {
    expect(describeSegment({})).toBe('ทุกคน');
    expect(describeSegment({ birthMonth: 12, gender: 'female', awayFor: 60 })).toBe('เกิดเดือนธันวาคม · หญิง · ไม่ได้มา 60 วันขึ้นไป');
  });
  it('turns the month over at midnight in Bangkok', () => {
    expect(monthNow(new Date('2026-12-31T16:59:59Z'))).toBe(12);
    expect(monthNow(new Date('2026-12-31T17:00:00Z'))).toBe(1);
  });
});
