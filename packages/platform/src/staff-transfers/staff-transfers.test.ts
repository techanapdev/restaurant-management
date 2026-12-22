import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, loanDatesProblem, loanPhase, todayIn, transferTab } from './index';

describe('dates', () => {
  it('counts and adds days across months', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
  });
  it('gives today in Bangkok', () => {
    // 2026-12-22 18:00 UTC is already the 23rd in Bangkok (UTC+7).
    expect(todayIn('Asia/Bangkok', new Date('2026-12-22T18:00:00Z'))).toBe('2026-12-23');
  });
});

describe('loanDatesProblem', () => {
  const today = '2026-12-22';
  it('accepts today to a few days later', () => expect(loanDatesProblem(today, '2026-12-24', today)).toBeNull());
  it('accepts a one-day loan', () => expect(loanDatesProblem('2026-12-25', '2026-12-25', today)).toBeNull());
  it('refuses a missing date', () => expect(loanDatesProblem('', '2026-12-24', today)).toContain('ระบุวัน'));
  it('refuses a start in the past', () => expect(loanDatesProblem('2026-12-21', '2026-12-24', today)).toContain('วันนี้'));
  it('refuses an end before the start', () => expect(loanDatesProblem('2026-12-24', '2026-12-23', today)).toContain('ก่อนวันเริ่ม'));
  it('allows 60 days but not 61', () => {
    expect(loanDatesProblem(today, addDays(today, 59), today)).toBeNull();
    expect(loanDatesProblem(today, addDays(today, 60), today)).toContain('60 วัน');
  });
  it('refuses asking too far ahead', () => expect(loanDatesProblem(addDays(today, 91), addDays(today, 92), today)).toContain('ล่วงหน้า'));
});

describe('tabs and phases', () => {
  it('sorts requests', () => {
    expect(transferTab({ status: 'pending', canDecide: true })).toBe('incoming');
    expect(transferTab({ status: 'pending', canDecide: false })).toBe('outgoing');
    expect(transferTab({ status: 'approved', canDecide: false })).toBe('history');
  });
  it('places a loan in time', () => {
    expect(loanPhase('2026-12-24', '2026-12-26', '2026-12-22')).toBe('upcoming');
    expect(loanPhase('2026-12-24', '2026-12-26', '2026-12-26')).toBe('active');
    expect(loanPhase('2026-12-24', '2026-12-26', '2026-12-27')).toBe('ended');
  });
});
