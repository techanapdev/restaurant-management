import { z } from "zod";
import { Id } from "@/lib/schemas";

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
export const PrintDocumentBody = z.object({ text: z.string().min(1).max(8000) });
export const FinishJobBody = z.object({ ok: z.boolean(), error: z.string().max(300).optional() });

export interface Printer { host: string; port: number; width: PaperWidth }

export interface BranchPrinting {
  stations: Array<{ id: string; key: string; name: string; output: "screen" | "printer" | "both"; printer: Printer | null }>;
  receiptPrinter: Printer | null;
  bridges: Array<{ id: string; name: string; createdAt: string; lastSeenAt: string | null }>;
  jobs: Array<{
    id: string; kind: "kitchen" | "receipt" | "test"; printer: string; status: "queued" | "printing" | "done" | "failed";
    attempts: number; error: string | null; createdAt: string; printedAt: string | null;
  }>;
}

/** A bridge is "online" if it asked for jobs within this many seconds. */
export const BRIDGE_ONLINE_SECONDS = 30;
