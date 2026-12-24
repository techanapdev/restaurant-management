import { toCsv } from "@rm/platform/csv";

/** Save rows as a CSV file that Excel opens as is. */
export function downloadCsv(name: string, rows: Parameters<typeof toCsv>[0]) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}
