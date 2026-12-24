import { expect, it } from 'vitest';
import { toCsv } from './index';

it('quotes what needs it and keeps Thai readable in Excel', () => {
  expect(toCsv([['ร้าน', 'ยอด'], ['ก, "ข"', 1500.5], [null, -3]])).toBe('\uFEFFร้าน,ยอด\r\n"ก, ""ข""",1500.5\r\n,-3\r\n');
});
it('does not let a shop name run as a formula', () => {
  expect(toCsv([['=HYPERLINK("x")'], ['+66'], [' @a'], ['a=b']])).toBe('\uFEFF"\'=HYPERLINK(""x"")"\r\n\'+66\r\n\' @a\r\na=b\r\n');
});
