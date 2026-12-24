import type { PrintAlert, PrintAlertPrinter } from "@rm/restaurant";
import { z } from "zod";
import { Id } from "@/lib/schemas";
import { BRIDGE_ONLINE_SECONDS } from "./constants";
export { BRIDGE_ONLINE_SECONDS };

export const BranchParams = z.object({ branchId: Id });
export const BridgeParams = z.object({ bridgeId: Id });
export const StationParams = z.object({ stationId: Id });
export const BillParams = z.object({ billId: Id });
export const JobParams = z.object({ jobId: Id });

export const PaperWidth = z.union([z.literal(58), z.literal(80)]);
export type PaperWidth = z.infer<typeof PaperWidth>;

/** A LAN printer. Hosts are IPv4 or simple names; the database re-checks. */
export const PrinterAddress = z.object({
  host: z.string().trim().min(1).max(253).regex(/^[A-Za-z0-9.-]+$/, "ใส่ IP เช่น 192.168.1.50"),
  port: z.number().int().min(1).max(65535).default(9100),
  width: PaperWidth.default(80),
});
export type PrinterAddress = z.input<typeof PrinterAddress>;

export const StationPrinterBody = z.object({
  output: z.enum(["screen", "printer", "both"]),
  printer: PrinterAddress.nullable(),
});
export type StationPrinterBody = z.input<typeof StationPrinterBody>;

export const ReceiptPrinterBody = z.object({ printer: PrinterAddress.nullable() });
export type ReceiptPrinterBody = z.input<typeof ReceiptPrinterBody>;

export const NewBridgeBody = z.object({ name: z.string().trim().min(1).max(60) });
export const TestPrintBody = z.object({ stationId: Id.nullable() });
/** Formatted by the cashier's device at the printer's width. */
export const PrintDocumentBody = z.object({ text: z.string().min(1).max(8000), /** Add the bill's rating code, when the branch asks for ratings. */ feedback: z.boolean().default(false) });
export const FinishJobBody = z.object({ ok: z.boolean(), error: z.string().max(300).optional() });

/** One of the branch's printers: a station's id, or the receipt printer. */
export const PrinterKey = z.union([z.literal("receipt"), Id]);
export const PrinterBackupBody = z.object({ printer: PrinterKey, backup: PrinterKey.nullable() });
export type PrinterBackupBody = z.infer<typeof PrinterBackupBody>;
/** `again`: one more copy of a slip that already came out (managers). */
export const ReprintBody = z.object({ again: z.boolean().default(false) });
export const RerouteBody = z.object({ printer: PrinterKey });
export const AcknowledgeBody = z.object({ jobIds: z.array(Id).min(1).max(50) });

/** What POS, checkout and kitchen screens show when slips do not print. */
export interface PrintAlerts {
  bridgeOnline: boolean;
  printers: PrintAlertPrinter[];
  items: PrintAlert[];
}

export interface Printer { host: string; port: number; width: PaperWidth }

export interface BranchPrinting {
  stations: Array<{ id: string; key: string; name: string; output: "screen" | "printer" | "both"; printer: Printer | null; backup: string | null }>;
  receiptPrinter: Printer | null;
  /** The station whose printer takes receipts when the receipt printer fails. */
  receiptBackup: string | null;
  bridges: Array<{ id: string; name: string; createdAt: string; lastSeenAt: string | null }>;
  jobs: Array<{
    id: string; kind: "kitchen" | "receipt" | "test" | "z_report" | "table_qr"; printer: string; status: "queued" | "printing" | "done" | "failed";
    attempts: number; error: string | null; createdAt: string; printedAt: string | null;
    /** The printer it was meant for, when it went to another one. */
    movedFrom: string | null; acknowledgedAt: string | null; acknowledgedBy: string | null;
  }>;
}

