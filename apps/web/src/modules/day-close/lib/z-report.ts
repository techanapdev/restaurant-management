import { baht, formatZReport, type ZReport } from "@rm/restaurant";
import type { DayClose, Method } from "../schema";

export const METHOD_ORDER: Method[] = ["cash", "promptpay", "card", "transfer", "other"];
export const METHOD_LABELS: Record<Method, string> = {
  cash: "เงินสด", promptpay: "พร้อมเพย์", card: "บัตร", transfer: "โอน", other: "อื่น ๆ",
};

/** Plain-text Z-report for one close, at the printer's paper width. */
export function zReportText(c: DayClose, names: { shopName: string; branchName: string }, columns: number): string {
  const z: ZReport = {
    ...names,
    businessDate: c.businessDate,
    closedAt: new Date(c.closedAt),
    closedBy: c.closedBy,
    byMethod: METHOD_ORDER.map((m) => ({ label: METHOD_LABELS[m], amount: baht(Number(c.byMethod[m] ?? 0)) })),
    paymentsTotal: baht(c.paymentsTotal),
    billsCount: c.billsCount,
    discountsTotal: baht(c.discountsTotal),
    voidsCount: c.voidsCount,
    voidsTotal: baht(c.voidsTotal),
    creditNotes: { count: c.creditNotesCount, total: baht(c.creditNotesTotal) },
    cash: c.cashExpected === null || c.cashCounted === null || c.cashDifference === null ? null : {
      expected: baht(c.cashExpected), counted: baht(c.cashCounted), difference: baht(c.cashDifference),
    },
    note: c.note,
  };
  return formatZReport(z, columns);
}
