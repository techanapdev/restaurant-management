import { api } from "@/lib/api/client";
import type { BranchPrinting, PrintAlerts, PrinterAddress, PrinterBackupBody, StationPrinterBody } from "./schema";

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
export const printDocument = (billId: string, text: string, feedback = false) =>
  api<{ id: string }>(`/bills/${billId}/print`, { method: "POST", body: { text, feedback } });
export const setPrinterBackup = (branchId: string, body: PrinterBackupBody) =>
  api<{ branchId: string }>(`/branches/${branchId}/printer-backup`, { method: "PUT", body });
/** Slips at this branch that did not print, as far as the signed-in person may deal with them. */
export const getPrintAlerts = (branchId: string, signal?: AbortSignal) => api<PrintAlerts>(`/branches/${branchId}/print-alerts`, { signal });
export const reprintJob = (jobId: string, again = false) =>
  api<{ id: string }>(`/print-jobs/${jobId}/reprint`, { method: "POST", body: { again } });
export const rerouteJob = (jobId: string, printer: string) =>
  api<{ id: string }>(`/print-jobs/${jobId}/reroute`, { method: "POST", body: { printer } });
export const acknowledgeJobs = (jobIds: string[]) =>
  api<{ count: number }>("/print-jobs/acknowledge", { method: "POST", body: { jobIds } });
