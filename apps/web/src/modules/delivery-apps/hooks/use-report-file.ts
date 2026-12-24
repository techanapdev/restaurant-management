"use client";
import { useMemo, useState } from "react";
import { readSheets, SHEET_MAX_BYTES, type Sheet } from "@rm/platform/sheets";
import {
  columnsProblem, findTable, guessColumns, payoutStores, PAYOUT_MAX_LINES, readPayoutLines, rememberedColumns, toBaht,
  type DeliveryApp, type PayoutColumns, type PayoutField,
} from "@rm/restaurant";
import type { Statement, StatementBody } from "../schema";

interface Opened { id: string; name: string; hash: string; sheets: Sheet[]; sheet: number; row: number; columns: PayoutColumns; store: string }

const sha256 = async (bytes: Uint8Array<ArrayBuffer>) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** An app's report opened on this device: which table and columns to read, and what they come to. */
export function useReportFile(app: DeliveryApp, lastColumns: Partial<Record<DeliveryApp, Statement["columns"]>>) {
  const [file, setFile] = useState<Opened | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  const columnsFor = (headings: readonly string[], forApp = app) => rememberedColumns(headings, lastColumns[forApp] ?? {}) ?? guessColumns(headings);
  const change = (next: Partial<Opened>) => setFile((f) => f && { ...f, ...next });

  async function open(picked: File) {
    setOpening(true);
    setError(null);
    setFile(null);
    try {
      if (picked.size > SHEET_MAX_BYTES) throw new Error("ไฟล์ใหญ่เกิน 10 MB");
      const bytes = new Uint8Array(await picked.arrayBuffer());
      const [sheets, hash] = await Promise.all([readSheets(bytes), sha256(bytes)]);
      const { sheet, row } = findTable(sheets);
      setFile({ id: crypto.randomUUID(), name: picked.name, hash, sheets, sheet, row, columns: columnsFor(sheets[sheet]!.rows[row] ?? []), store: "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "เปิดไฟล์ไม่ได้");
    } finally {
      setOpening(false);
    }
  }

  const read = useMemo(() => {
    if (!file) return null;
    const { rows } = file.sheets[file.sheet]!;
    const stores = file.columns.store === undefined ? [] : payoutStores(rows, file.row, file.columns);
    const problem = columnsProblem(file.columns) ?? (stores.length > 1 && !file.store ? "ไฟล์นี้มีหลายสาขา เลือกว่าแถวไหนเป็นของสาขานี้" : null);
    const reading = problem ? null : readPayoutLines(rows, file.row, file.columns, file.store || undefined);
    const empty = reading && (reading.lines.length === 0 ? "อ่านรายการไม่ได้เลย ตรวจแถวหัวตารางและคอลัมน์"
      : reading.lines.length > PAYOUT_MAX_LINES ? `ไฟล์มีเกิน ${PAYOUT_MAX_LINES.toLocaleString("en")} รายการ แบ่งเป็นช่วงวันที่สั้นลง` : null);
    return { headings: rows[file.row] ?? [], stores, reading: empty ? null : reading, problem: problem ?? empty };
  }, [file]);

  /** What is sent: the chosen columns only. */
  function body(): StatementBody | null {
    if (!file || !read?.reading) return null;
    const columns = Object.fromEntries((Object.entries(file.columns) as Array<[PayoutField, number]>).flatMap(([f, at]) => {
      const name = read.headings[at];
      return name && name.length <= 100 ? [[f, name]] : [];
    }));
    return {
      id: file.id, app, fileName: file.name.slice(0, 200), fileHash: file.hash, columns,
      lines: read.reading.lines.map((l) => ({ ...l, gross: toBaht(l.gross), fee: toBaht(l.fee), net: toBaht(l.net) })),
    };
  }

  return {
    file, read, error, opening, open, body,
    close: () => { setFile(null); setError(null); },
    setColumn: (field: PayoutField, at: number | undefined) => change({ columns: { ...file?.columns, [field]: at }, store: "" }),
    setStore: (store: string) => change({ store }),
    setRow: (row: number) => file && change({ row, columns: columnsFor(file.sheets[file.sheet]!.rows[row] ?? []), store: "" }),
    setSheet: (sheet: number) => {
      if (!file) return;
      const { row } = findTable([file.sheets[sheet]!]);
      change({ sheet, row, columns: columnsFor(file.sheets[sheet]!.rows[row] ?? []), store: "" });
    },
    /** The app was changed after the file was opened. */
    forApp: (next: DeliveryApp) => file && change({ columns: columnsFor(file.sheets[file.sheet]!.rows[file.row] ?? [], next), store: "" }),
  };
}
