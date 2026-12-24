/**
 * CSV that Excel opens as is: UTF-8 with a BOM (Thai), CRLF, quoted where needed. Text that a spreadsheet
 * would run as a formula gets a leading apostrophe; numbers stay numbers.
 */
export function toCsv(rows: ReadonlyArray<ReadonlyArray<string | number | null>>): string {
  const cell = (v: string | number | null) => {
    if (v === null) return '';
    if (typeof v === 'number') return String(v);
    const safe = /^\s*[=+\-@]|^[\t\r]/.test(v) ? `'${v}` : v;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
