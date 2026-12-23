import { api } from "@/lib/api/client";
import type { Checkout, CreditNote, CreditNoteBody, CreditNotes, DayBill, DiscountBody, MoveBody, PaymentBody, PaymentResult, ScanResult, TaxInvoice, TaxInvoiceBody, VoidBody } from "./schema";

type Ref = { id: string };

export const fetchCheckout = (sessionId: string, signal?: AbortSignal) =>
  api<Checkout>(`/table-sessions/${sessionId}/checkout`, { signal });

export const prepareBill = (sessionId: string) => api<Ref>(`/table-sessions/${sessionId}/bills`, { method: "POST" });

export const setLeftover = (sessionId: string, grams: number) =>
  api<Ref>(`/table-sessions/${sessionId}/leftover`, { method: "PUT", body: { grams } });

export const reopenSession = (sessionId: string) => api<Ref>(`/table-sessions/${sessionId}/reopen`, { method: "POST" });

export const splitEvenly = (billId: string, parts: number) =>
  api<{ ids: string[] }>(`/bills/${billId}/split`, { method: "POST", body: { parts } });

export const moveLines = (billId: string, lines: MoveBody["lines"]) =>
  api<Ref>(`/bills/${billId}/move`, { method: "POST", body: { lines } });

export const mergeBills = (targetId: string, sourceBillId: string) =>
  api<Ref>(`/bills/${targetId}/merge`, { method: "POST", body: { sourceBillId } });

export const setDiscount = (billId: string, body: DiscountBody) => api<Ref>(`/bills/${billId}/discount`, { method: "PUT", body });

export const recordPayment = (billId: string, body: PaymentBody) =>
  api<PaymentResult>(`/bills/${billId}/payments`, { method: "POST", body });

export const voidBill = (billId: string, body: VoidBody) => api<Ref>(`/bills/${billId}/void`, { method: "POST", body });
/** Bills of one day (YYYY-MM-DD; today when left out). */
export const fetchDayBills = (branchId: string, date?: string, signal?: AbortSignal) =>
  api<DayBill[]>(`/branches/${branchId}/bills${date ? `?date=${date}` : ""}`, { signal });

export const confirmPayment = (paymentId: string, accept: boolean) =>
  api<PaymentResult>(`/payments/${paymentId}/confirm`, { method: "POST", body: { accept } });

/** Issue the bill's tax invoice; for an invoiced bill this returns the existing one (reprint). */
export const issueTaxInvoice = (billId: string, buyer: TaxInvoiceBody) =>
  api<TaxInvoice>(`/bills/${billId}/tax-invoice`, { method: "POST", body: buyer });

export const fetchTaxInvoice = (billId: string) => api<TaxInvoice>(`/bills/${billId}/tax-invoice`);

/** Credit notes on the bill's tax invoice; issuing refunds the customer today. */
export const fetchCreditNotes = (billId: string, signal?: AbortSignal) => api<CreditNotes>(`/bills/${billId}/credit-notes`, { signal });
export const issueCreditNote = (billId: string, body: CreditNoteBody) =>
  api<CreditNote>(`/bills/${billId}/credit-notes`, { method: "POST", body });

export const applyPreset = (billId: string, presetId: string | null) =>
  api<{ id: string }>(`/bills/${billId}/preset`, { method: "PUT", body: { presetId } });
export const setBillMember = (billId: string, customerId: string | null) =>
  api<{ id: string }>(`/bills/${billId}/member`, { method: "PUT", body: { customerId } });
export const redeemPoints = (billId: string, points: number) =>
  api<{ id: string }>(`/bills/${billId}/points`, { method: "PUT", body: { points } });
export const applyPromoCode = (billId: string, code: string) =>
  api<{ promotion: string; amount: number }>(`/bills/${billId}/promotion`, { method: "PUT", body: { code } });
export const scanMember = (billId: string, code: string) =>
  api<ScanResult>(`/bills/${billId}/scan`, { method: "POST", body: { code } });
export const removePromo = (billId: string) => api<{ id: string }>(`/bills/${billId}/promotion`, { method: "DELETE" });
