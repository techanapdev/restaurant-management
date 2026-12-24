import { expect, it } from 'vitest';
import { newCalls, queueText } from './pickup';

it('writes queue numbers with three digits, more when needed', () => {
  expect([1, 45, 999, 1000].map(queueText)).toEqual(['001', '045', '999', '1000']);
});

it('announces only calls made while the screen is open, and a repeated call again', () => {
  expect(newCalls(null, ['a1'])).toEqual([]);
  expect(newCalls(new Set(['a1']), ['a1'])).toEqual([]);
  expect(newCalls(new Set(['a1']), ['a2', 'b1', 'a1'])).toEqual(['a2', 'b1']);
});
