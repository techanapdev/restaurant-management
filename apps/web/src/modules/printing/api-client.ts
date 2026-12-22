import { api } from "@/lib/api/client";
import type { BranchPrinting, PrinterAddress, StationPrinterBody } from "./schema";

export const getPrinting = (branchId: string) => api<BranchPrinting>(`/branches/${branchId}/printing`);
export const addBridge = (branchId: string, name: string) =>
  api<{ id: string; token: string }>(`/branches/${branchId}/print-bridges`, { method: "POST", body: { name } });
export const revokeBridge = (bridgeId: string) => api<{ id: string }>(`/print-bridges/${bridgeId}`, { method: "DELETE" });
export const setStationPrinter = (stationId: string, body: StationPrinterBody) =>
  api<{ id: string }>(`/kitchen-stations/${stationId}/printer`, { method: "PUT", body });
export const setReceiptPrinter = (branchId: string, printer: PrinterAddress | null) =>
  api<{ branchId: string }>(`/branches/${branchId}/receipt-printer`, { method: "PUT", body: { printer } });
export const printTest = (branchId: string, stationId: string | null) =>
  api<{ id: string }>(`/branches/${branchId}/print-test`, { method: "POST", body: { stationId } });
/** Queue a formatted receipt / tax invoice on the branch's receipt printer. */
export const printDocument = (billId: string, text: string) =>
  api<{ id: string }>(`/bills/${billId}/print`, { method: "POST", body: { text } });
