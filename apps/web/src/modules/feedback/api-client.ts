import { api } from "@/lib/api/client";
import type { AnswerBody, FeedbackPage } from "./schema";

export const fetchFeedbackPage = (token: string, signal?: AbortSignal) => api<FeedbackPage>(`/feedback/${token}`, { signal });
export const sendAnswer = (token: string, body: AnswerBody) => api<{ sent: true }>(`/feedback/${token}`, { method: "POST", body });

/** A paid bill's rating code; null when the branch doesn't ask or the bill is too old. */
export const feedbackLink = (billId: string) => api<{ token: string | null }>(`/bills/${billId}/feedback-link`, { method: "POST" });
export const setFeedback = (branchId: string, enabled: boolean) =>
  api<{ branchId: string }>(`/branches/${branchId}/feedback`, { method: "PUT", body: { enabled } });
