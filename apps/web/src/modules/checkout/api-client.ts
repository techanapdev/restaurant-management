import { api } from "@/lib/api/client";
import type { Checkout, DiscountBody, MoveBody, PaymentBody, PaymentResult } from "./schema";

type Ref = { id: string };

export const fetchCheckout = (sessionId: string, signal?: AbortSignal) =>
  api<Checkout>(`/table-sessions/${sessionId}/checkout`, { signal });

export const prepareBill = (sessionId: string) => api<Ref>(`/table-sessions/${sessionId}/bills`, { method: "POST" });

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
