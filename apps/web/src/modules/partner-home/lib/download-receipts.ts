import { toCsv } from "@rm/platform/csv";
import { listReceipts } from "../api-client";
import type { Receipt } from "../schema";

const SIZE = 200;
const HEAD = ["วันที่รับ", "ร้าน", "รอบครบกำหนด", "รอบ", "จำนวนเงิน (บาท)", "บันทึกโดย", "สถานะ", "ยกเลิกเมื่อ", "ยกเลิกโดย", "เหตุผล"];
/** "2026-12-23 14:05", Bangkok: sorts and opens the same in every spreadsheet. */
const at = (iso: string | null) => iso && new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Bangkok", dateStyle: "short", timeStyle: "short" });

/** Every receipt (of one shop, if chosen) as a CSV file, fetched a page at a time. */
export async function downloadReceipts(partnerId: string, shop?: string) {
  const all = new Map<string, Receipt>(); // by id: one recorded meanwhile shifts the pages
  for (let page = 1, total = 1; (page - 1) * SIZE < total; page++) {
    const part = await listReceipts(partnerId, { shop, page, size: SIZE });
    total = part.total;
    for (const r of part.rows) all.set(r.id, r);
  }
  const csv = toCsv([HEAD, ...[...all.values()].map((r) => [
    at(r.receivedAt), r.shopName, r.dueOn, r.cycle === "yearly" ? "รายปี" : "รายเดือน", Number(r.amount), r.recordedBy,
    r.cancelledAt ? "ยกเลิก" : "รับแล้ว", at(r.cancelledAt), r.cancelledBy, r.cancelReason,
  ])]);
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: `partner-receipts-${at(new Date().toISOString())!.slice(0, 10)}.csv` }).click();
  URL.revokeObjectURL(url);
}
