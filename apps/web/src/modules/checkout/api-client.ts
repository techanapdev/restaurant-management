import { api } from "@/lib/api/client";
import type { Checkout, DiscountBody, MoveBody, PaymentBody, PaymentResult, TaxInvoice, TaxInvoiceBody } from "./schema";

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

export const confirmPayment = (paymentId: string, accept: boolean) =>
  api<PaymentResult>(`/payments/${paymentId}/confirm`, { method: "POST", body: { accept } });

/** Issue the bill's tax invoice; for an invoiced bill this returns the existing one (reprint). */
export const issueTaxInvoice = (billId: string, buyer: TaxInvoiceBody) =>
  api<TaxInvoice>(`/bills/${billId}/tax-invoice`, { method: "POST", body: buyer });

export const fetchTaxInvoice = (billId: string) => api<TaxInvoice>(`/bills/${billId}/tax-invoice`);

export const applyPreset = (billId: string, presetId: string | null) =>
  api<{ id: string }>(`/bills/${billId}/preset`, { method: "PUT", body: { presetId } });
export const setBillMember = (billId: string, customerId: string | null) =>
  api<{ id: string }>(`/bills/${billId}/member`, { method: "PUT", body: { customerId } });
export const redeemPoints = (billId: string, points: number) =>
  api<{ id: string }>(`/bills/${billId}/points`, { method: "PUT", body: { points } });
