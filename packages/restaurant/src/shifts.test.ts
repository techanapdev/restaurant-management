import { describe, expect, it } from 'vitest';
import { attendance, hoursText, labourPercent, mondayOf, plannedMinutes, shopSpan, shopTime, weekDays, type PlannedShift, type TimeEntry } from './shifts';

const span = shopSpan('2026-11-02', '10:00', '19:00');
const shift: PlannedShift = { id: 's', userId: 'u', day: '2026-11-02', startsAt: span.from, endsAt: span.to, breakMinutes: 60, note: '' };
const entry = (over: Partial<TimeEntry>): TimeEntry => ({
  id: 'e', userId: 'u', shiftId: 's', day: '2026-11-02', clockIn: span.from, clockOut: span.to, breakMinutes: 60, minutes: 480, missedOut: false, editReason: null, editedBy: null, ...over,
});
const at = (time: string) => Date.parse(`2026-11-02T${time}:00+07:00`);

describe('weeks', () => {
  it('start on Monday, Sunday included', () => {
    expect(mondayOf('2026-11-02')).toBe('2026-11-02');
    expect(mondayOf('2026-11-08')).toBe('2026-11-02');
    expect(weekDays('2026-12-28')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  });
});

describe('shop time', () => {
  it('ends the next day when the end is not after the start', () => {
    expect(shopSpan('2026-12-31', '18:00', '02:00')).toEqual({ from: '2026-12-31T11:00:00.000Z', to: '2026-12-31T19:00:00.000Z' });
    expect(shopTime('2026-12-31T19:00:00.000Z')).toBe('02:00');
  });
});

describe('attendance', () => {
  it('without hours: planned, waiting, absent', () => {
    expect(attendance(shift, [], at('10:04')).state).toBe('planned');
    expect(attendance(shift, [], at('10:06')).state).toBe('waiting');
    expect(attendance(shift, [], at('19:00')).state).toBe('absent');
  });
  it('allows a few minutes, then counts from the start', () => {
    expect(attendance(shift, [entry({ clockIn: new Date(at('10:05')).toISOString() })], at('20:00'))).toEqual({ state: 'done', late: 0 });
    expect(attendance(shift, [entry({ clockIn: new Date(at('10:12')).toISOString(), clockOut: null })], at('12:00'))).toEqual({ state: 'working', late: 12 });
  });
  it('flags a missing clock-out and ignores hours of another shift', () => {
    expect(attendance(shift, [entry({ missedOut: true, clockOut: null })], at('20:00')).state).toBe('missed');
    expect(attendance(shift, [entry({ shiftId: null })], at('20:00')).state).toBe('absent');
  });
});

describe('numbers', () => {
  it('hours, plans and percent', () => {
    expect(plannedMinutes([shift, shift])).toBe(960);
    expect([hoursText(0), hoursText(45), hoursText(450), hoursText(480)]).toEqual(['0 ชม.', '45 น.', '7 ชม. 30 น.', '8 ชม.']);
    expect(labourPercent(1480, 5000)).toBe(29.6);
    expect(labourPercent(100, 0)).toBeNull();
  });
});
